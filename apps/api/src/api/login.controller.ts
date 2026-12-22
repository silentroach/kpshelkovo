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
  UseFilters
} from '@nestjs/common';
import type { callbackResponseSchema, loginResponseSchema } from '@shelkovo/api-contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';

import { AuthService } from '../auth/auth.service.ts';
import { attemptSeconds } from '../sessions/sessions.service.ts';
import { AccessGuard, auditClient, AuthErrors } from './auth-access.ts';
import { readCookies, setBinding, setSession } from './auth-cookies.ts';
import { confirmation, loginQuery, ZodPipe } from './inputs.ts';

@Controller({ path: 'auth', version: '1' })
@UseFilters(AuthErrors)
export class LoginController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AccessGuard) private readonly guard: AccessGuard
  ) {}

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(
    @Query(new ZodPipe(loginQuery)) query: z.infer<typeof loginQuery>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof loginResponseSchema>> {
    await this.guard.check(request);
    const { binding, authorizationUrl } = await this.auth.begin(query.returnTo);
    setBinding(reply, binding, attemptSeconds);
    return { authorizationUrl };
  }

  @Post('callback')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async callback(
    @Body(new ZodPipe(confirmation)) input: z.infer<typeof confirmation>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<z.infer<typeof callbackResponseSchema>> {
    this.auth.checkOrigin(request.headers.origin);
    const { binding, sid } = readCookies(request);
    const { issued, redirectUrl } = await this.auth.confirm(
      input,
      auditClient(request),
      binding,
      sid
    );
    setBinding(reply, '', 0);
    setSession(reply, issued.sid, issued.maxAge);
    return { redirectUrl };
  }
}
