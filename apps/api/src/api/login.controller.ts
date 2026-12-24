import {
  Body,
  Controller,
  Header,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UseFilters,
  UseGuards
} from '@nestjs/common';
import type { callbackResponseSchema, loginResponseSchema } from '@shelkovo/api-contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';

import { AuthService } from '../auth/auth.service.ts';
import { attemptSeconds } from '../sessions/sessions.service.ts';
import { auditClient } from './auth-access.ts';
import { readCookies, setBinding, setSession } from './auth-cookies.ts';
import { AuthErrors } from './auth-errors.filter.ts';
import { confirmation, loginQuery, ZodPipe } from './inputs.ts';
import { LoginGuard } from './login.guard.ts';

/** Обслуживает вход с сайта через Яндекс ID и возврат после повторной проверки личности. */
@Controller({ path: 'auth', version: '1' })
@UseFilters(AuthErrors)
export class LoginController {
  public constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  /** Создаёт попытку входа по кнопке «Войти с Яндекс ID» в шапке или личном кабинете. */
  @Post('login')
  @UseGuards(LoginGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  public async login(
    @Query(new ZodPipe(loginQuery)) query: z.infer<typeof loginQuery>,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof loginResponseSchema>> {
    const { binding, authorizationUrl } = await this.auth.beginLogin(query.returnTo);
    setBinding(reply, binding, attemptSeconds);
    return { authorizationUrl };
  }

  /** Страница возврата из Яндекса передаёт результат входа или проверки перед удалением аккаунта. */
  @Post('callback')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  public async callback(
    @Body(new ZodPipe(confirmation)) input: z.infer<typeof confirmation>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof callbackResponseSchema>> {
    this.auth.checkOrigin(request.headers.origin);
    const { binding, sid } = readCookies(request);
    const { issued, redirectUrl, deletion } = await this.auth.confirm(
      input,
      auditClient(request),
      binding,
      sid
    );
    setBinding(reply, '', 0);
    if (issued) {
      setSession(reply, issued.sid, issued.maxAge);
    }
    return { redirectUrl, deletion };
  }
}
