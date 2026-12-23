import {
  BadRequestException,
  Catch,
  createParamDecorator,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type ArgumentsHost,
  type CanActivate,
  type ExceptionFilter,
  type ExecutionContext
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { normalizeUserAgent } from '../accounts/user-agent.ts';
import { AuthService } from '../auth/auth.service.ts';
import type { Access } from '../auth/auth.types.ts';
import { YandexError } from '../yandex/yandex.service.ts';
import { readCookies } from './auth-cookies.ts';

export const auditClient = (request: FastifyRequest) => ({
  ip: request.ip,
  userAgent: normalizeUserAgent(request.headers['user-agent'])
});

// Не передаём ошибки драйверов и параметры OAuth в ответы и стандартный лог Nest.
@Catch()
export class AuthErrors implements ExceptionFilter {
  public catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    if (
      error instanceof UnauthorizedException ||
      error instanceof ForbiddenException ||
      error instanceof BadRequestException
    ) {
      return reply.code(error.getStatus()).send(error.getResponse());
    }
    if (error instanceof YandexError) {
      return reply.code(502).send();
    }
    return reply.code(503).send({ status: 'unavailable' });
  }
}

const current = Symbol('current');

export const Current = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<{ [current]: Access }>()[current]
);

async function checkAccess(auth: AuthService, request: FastifyRequest) {
  const write = request.method !== 'GET' && request.method !== 'HEAD';
  if (write) {
    auth.checkOrigin(request.headers.origin);
  }
  const access = await auth.access(readCookies(request).sid);
  if (write && access) {
    auth.checkToken(access, request.headers['x-csrf-token']);
  }
  return access;
}

@Injectable()
export class LoginGuard implements CanActivate {
  public constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  public async canActivate(context: ExecutionContext) {
    const access = await checkAccess(
      this.auth,
      context.switchToHttp().getRequest<FastifyRequest>()
    );
    if (access?.account.deletionRequestedAt) {
      throw new ForbiddenException();
    }
    return true;
  }
}

@Injectable()
export class AccessGuard implements CanActivate {
  public constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  public async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    http.getResponse<FastifyReply>().header('Cache-Control', 'no-store');
    const request = http.getRequest<FastifyRequest & { [current]?: Access }>();
    const access = await checkAccess(this.auth, request);
    if (!access) {
      throw new UnauthorizedException();
    }
    request[current] = access;
    return true;
  }
}
