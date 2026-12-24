import {
  createParamDecorator,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { AuthService } from '../auth/auth.service.ts';
import type { Access } from '../auth/auth.types.ts';
import { checkAccess } from './auth-access.ts';

const current = Symbol('current');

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

export const Current = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<{ [current]: Access }>()[current]
);

// После AccessGuard: ограниченный сеанс нужен только для управления удалением и выхода.
export const activeAccount: CanActivate = {
  canActivate(context) {
    const access = context.switchToHttp().getRequest<{ [current]: Access }>()[current];
    return !access.account.deletionRequestedAt;
  }
};
