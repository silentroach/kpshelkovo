import { timingSafeEqual } from 'node:crypto';

import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { AccountsService } from '../accounts/accounts.service.ts';
import type { AccountClient } from '../accounts/accounts.types.ts';
import { authConfig } from '../config/config.ts';
import { SessionsService } from '../sessions/sessions.service.ts';
import { YandexService } from '../yandex/yandex.service.ts';
import type { Access, Confirmation } from './auth.types.ts';

const destination = (origin: string, path?: string) => {
  const fallback = `${origin}/profile/`;
  const url = path?.startsWith('/') ? URL.parse(path, origin) : undefined;
  if (
    !url ||
    url.origin !== origin ||
    url.username ||
    url.password ||
    /^\/(?:api|auth\/callback)(?:\/|$)/i.test(url.pathname)
  ) {
    return fallback;
  }
  return url.href;
};

@Injectable()
export class AuthService {
  public constructor(
    @Inject(authConfig.KEY) private readonly config: ConfigType<typeof authConfig>,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(YandexService) private readonly yandex: YandexService
  ) {}

  public checkOrigin(origin?: string) {
    if (origin !== this.config.origin) {
      throw new ForbiddenException();
    }
  }

  public async access(sid?: string): Promise<Access | undefined> {
    if (!sid) {
      return;
    }
    const session = await this.sessions.read(sid);
    if (!session) {
      return;
    }
    const account = await this.accounts.find(session.id, session.version);
    if (!account) {
      return;
    }
    return { sid, account, csrfToken: session.csrfToken };
  }

  public checkToken(access: Access, token?: string | readonly string[]) {
    if (
      typeof token !== 'string' ||
      Buffer.byteLength(token) !== Buffer.byteLength(access.csrfToken) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(access.csrfToken))
    ) {
      throw new ForbiddenException();
    }
  }

  public async begin(returnTo?: string) {
    const attempt = await this.sessions.begin(destination(this.config.origin, returnTo));
    return {
      binding: attempt.binding,
      authorizationUrl: this.yandex.authorize(attempt.state, attempt.verifier)
    };
  }

  public async confirm(
    input: Confirmation,
    client: AccountClient,
    binding?: string,
    previousSid?: string
  ) {
    if (!binding) {
      throw new BadRequestException();
    }
    const attempt = await this.sessions.consume(input.state, binding);
    if (!attempt || !input.code || input.error !== undefined) {
      throw new BadRequestException();
    }
    const profile = await this.yandex.exchange(input.code, attempt.verifier);
    const { created, issued } = await this.accounts.login(profile, client, (account) =>
      this.sessions.issue(account.id, account.version)
    );
    if (previousSid) {
      await this.sessions.revoke(previousSid);
    }
    return { issued, redirectUrl: created ? `${this.config.origin}/profile/` : attempt.returnTo };
  }

  public async renew(access: Access) {
    const seconds = await this.sessions.renew(access.sid);
    if (!seconds) {
      throw new UnauthorizedException();
    }
    return seconds;
  }

  public async logout({ account, sid }: Access, client: AccountClient, all: boolean) {
    const done = await this.accounts.logout(account.id, account.version, client, all, () =>
      this.sessions.revoke(sid)
    );
    if (!done) {
      throw new UnauthorizedException();
    }
  }
}
