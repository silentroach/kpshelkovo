import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UseFilters,
  UseGuards
} from '@nestjs/common';
import type {
  csrfResponseSchema,
  loginResponseSchema,
  profileResponseSchema,
  sessionResponseSchema
} from '@shelkovo/api-contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';

import { AuthService } from '../auth/auth.service.ts';
import type { Access } from '../auth/auth.types.ts';
import { attemptSeconds } from '../sessions/sessions.service.ts';
import { AccessGuard, Current } from './access.guard.ts';
import { auditClient } from './auth-access.ts';
import { readCookies, setBinding, setSession } from './auth-cookies.ts';
import { AuthErrors } from './auth-errors.filter.ts';
import { deletionForm, logoutQuery, ZodPipe } from './inputs.ts';

/** Отдаёт данные профиля для шапки и кабинета, управляет сеансами и удалением аккаунта. */
@Controller({ version: '1' })
@UseGuards(AccessGuard)
@UseFilters(AuthErrors)
export class SessionController {
  public constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  private async renew(access: Access, reply: FastifyReply): Promise<void> {
    const seconds = await this.auth.renew(access);
    setSession(reply, access.sid, seconds, readCookies(reply.request).marker);
  }

  /** На публичной странице шапка загружает данные меню, если есть маркер сеанса, но нет кеша. */
  @Get('session')
  public async session(
    @Current() access: Access,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof sessionResponseSchema>> {
    await this.renew(access, reply);
    if (access.account.deletionRequestedAt) {
      return { pending: true };
    }
    const { firstName, lastName, avatarId } = access.account;
    return { firstName, lastName, avatarId };
  }

  /** Кабинет запрашивает профиль при открытии, после подтверждения или отмены удаления. */
  @Get('profile')
  public async profile(
    @Current() access: Access,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof profileResponseSchema>> {
    await this.renew(access, reply);
    if (access.account.deletionRequestedAt) {
      return { pending: true, csrfToken: access.csrfToken };
    }
    const { firstName, lastName, avatarId, email } = access.account;
    return { firstName, lastName, avatarId, email, csrfToken: access.csrfToken };
  }

  /** Меню в шапке запрашивает токен перед выходом, если его ещё нет на странице. */
  @Get('session/csrf')
  public csrf(@Current() access: Access): z.infer<typeof csrfResponseSchema> {
    return { csrfToken: access.csrfToken };
  }

  /** Запускает повторную проверку Яндекс ID из диалога удаления в разделе «Безопасность». */
  @Post('deletion/verify')
  @HttpCode(200)
  public async verify(
    @Current() access: Access,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof loginResponseSchema>> {
    const { binding, authorizationUrl } = await this.auth.beginDeletionVerification(access);
    setBinding(reply, binding, attemptSeconds);
    return { authorizationUrl };
  }

  /** Отмечает аккаунт на удаление по кнопке «Подтвердить удаление» в кабинете. */
  @Post('deletion')
  @HttpCode(204)
  public async requestDeletion(
    @Current() access: Access,
    @Body(new ZodPipe(deletionForm)) form: z.infer<typeof deletionForm>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const issued = await this.auth.requestDeletion(access, auditClient(request), form.grant);
    setSession(reply, issued.sid, issued.maxAge);
  }

  /** Восстанавливает доступ по кнопке «Отменить удаление» в кабинете. */
  @Delete('deletion')
  @HttpCode(204)
  public async cancel(
    @Current() access: Access,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    const issued = await this.auth.cancelDeletion(access, auditClient(request));
    setSession(reply, issued.sid, issued.maxAge);
  }

  /** Завершает текущий сеанс по команде из меню или кабинета, все сеансы — из «Безопасности». */
  @Delete('session')
  @HttpCode(204)
  public async logout(
    @Current() access: Access,
    @Query(new ZodPipe(logoutQuery)) query: z.infer<typeof logoutQuery>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    await this.auth.logout(access, auditClient(request), query.all === 'true');
    setSession(reply, '', 0);
  }
}
