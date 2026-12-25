import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { AuthService } from '../auth/auth.service.ts';
import { checkAccess } from './auth-access.ts';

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
