import { createHash, timingSafeEqual } from 'node:crypto';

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
import type { Access, Authorization, Confirmation } from './auth.types.ts';

const securityPath = '/profile/security/';

const deletionBinding = ({ sid, account }: Access): string =>
  createHash('sha256')
    .update(JSON.stringify([sid, account.id, account.version]))
    .digest('hex');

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

  public beginLogin(returnTo?: string): Promise<Authorization> {
    return this.authorize(destination(this.config.origin, returnTo));
  }

  public beginDeletionVerification(access: Access): Promise<Authorization> {
    if (access.account.deletionRequestedAt) {
      throw new ForbiddenException();
    }
    return this.authorize(`${this.config.origin}${securityPath}`, deletionBinding(access));
  }

  private async authorize(returnTo: string, deletion?: string): Promise<Authorization> {
    const attempt = await this.sessions.begin(returnTo, deletion);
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
    if (!attempt) {
      throw new BadRequestException();
    }
    if (attempt.deletion) {
      const deletion = await this.verifyDeletion(
        input,
        client,
        attempt.verifier,
        attempt.deletion,
        previousSid
      );
      return { redirectUrl: `${this.config.origin}${securityPath}`, deletion };
    }
    if (!input.code || input.error !== undefined) {
      throw new BadRequestException();
    }
    const profile = await this.yandex.exchange(input.code, attempt.verifier);
    const { created, issued, pending } = await this.accounts.login(profile, client, (account) =>
      this.sessions.issue(account.id, account.version)
    );
    if (previousSid) {
      await this.sessions.revoke(previousSid);
    }
    return {
      issued,
      redirectUrl: created || pending ? `${this.config.origin}/profile/` : attempt.returnTo
    };
  }

  private async verifyDeletion(
    input: Confirmation,
    client: AccountClient,
    verifier: string,
    binding: string,
    sid?: string
  ): Promise<string> {
    const access = await this.access(sid);
    if (!access || binding !== deletionBinding(access)) {
      throw new UnauthorizedException();
    }
    if (!input.code || input.error !== undefined) {
      return 'retry';
    }
    const { yandexId } = await this.yandex.exchange(input.code, verifier);
    if (!(await this.accounts.verifyDeletion(access.account, client, yandexId))) {
      return 'retry';
    }
    return this.sessions.grant(binding);
  }

  public async requestDeletion(access: Access, client: AccountClient, grant: string) {
    if (
      access.account.deletionRequestedAt ||
      !(await this.sessions.consumeGrant(deletionBinding(access), grant))
    ) {
      throw new BadRequestException();
    }
    return this.changeDeletion(access.account, client, 'request');
  }

  public async cancelDeletion({ account }: Access, client: AccountClient) {
    if (!account.deletionRequestedAt) {
      throw new ForbiddenException();
    }
    return this.changeDeletion(account, client, 'cancel');
  }

  private async changeDeletion(
    account: Access['account'],
    client: AccountClient,
    action: 'request' | 'cancel'
  ) {
    const version = await this.accounts.changeDeletion(account, client, action);
    if (!version) {
      throw new UnauthorizedException();
    }
    return this.sessions.issue(account.id, version);
  }

  public async renew(access: Access) {
    const seconds = await this.sessions.renew(access.sid);
    if (!seconds) {
      throw new UnauthorizedException();
    }
    return seconds;
  }

  public async logout({ account, sid }: Access, client: AccountClient, all: boolean) {
    if (all && account.deletionRequestedAt) {
      throw new ForbiddenException();
    }
    const done = await this.accounts.logout(account.id, account.version, client, all, () =>
      this.sessions.revoke(sid)
    );
    if (!done) {
      throw new UnauthorizedException();
    }
  }
}
