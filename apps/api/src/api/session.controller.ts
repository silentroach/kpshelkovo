import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Query,
  Req,
  Res,
  UseFilters,
  UseGuards
} from '@nestjs/common';
import type {
  csrfResponseSchema,
  profileResponseSchema,
  sessionResponseSchema
} from '@shelkovo/api-contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';

import { AuthService } from '../auth/auth.service.ts';
import type { Access } from '../auth/auth.types.ts';
import { AccessGuard, auditClient, AuthErrors, Current } from './auth-access.ts';
import { readCookies, setSession } from './auth-cookies.ts';
import { logoutQuery, ZodPipe } from './inputs.ts';

@Controller({ version: '1' })
@UseGuards(AccessGuard)
@UseFilters(AuthErrors)
export class SessionController {
  public constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  private async renew(access: Access, reply: FastifyReply): Promise<void> {
    const seconds = await this.auth.renew(access);
    setSession(reply, access.sid, seconds, readCookies(reply.request).marker);
  }

  @Get('session')
  public async session(
    @Current() access: Access,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof sessionResponseSchema>> {
    await this.renew(access, reply);
    const { firstName, lastName, avatarId } = access.account;
    return { firstName, lastName, avatarId };
  }

  @Get('profile')
  public async profile(
    @Current() access: Access,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof profileResponseSchema>> {
    await this.renew(access, reply);
    const { firstName, lastName, avatarId, email } = access.account;
    return { firstName, lastName, avatarId, email, csrfToken: access.csrfToken };
  }

  @Get('session/csrf')
  public csrf(@Current() access: Access): z.infer<typeof csrfResponseSchema> {
    return { csrfToken: access.csrfToken };
  }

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
