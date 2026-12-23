import { randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { SessionsRepository } from './sessions.repository.ts';

export const attemptSeconds = 600;
const idleSeconds = 30 * 86400;
const lifetimeMs = 90 * 86400 * 1000;

const token = () => randomBytes(32).toString('base64url');

@Injectable()
export class SessionsService {
  public constructor(@Inject(SessionsRepository) private readonly repository: SessionsRepository) {}

  public async issue(id: string, version: number) {
    const sid = token();
    const csrfToken = token();
    const issuedAt = Date.now();
    const deadline = issuedAt + idleSeconds * 1000;
    await this.repository.createSession(sid, { id, version, csrfToken, issuedAt }, deadline);
    return { sid, csrfToken, maxAge: idleSeconds };
  }

  public async read(sid: string) {
    const value = await this.repository.load(sid);
    if (!value || value.issuedAt + lifetimeMs <= Date.now()) {
      return;
    }
    return { id: value.id, version: value.version, csrfToken: value.csrfToken };
  }

  public async renew(sid: string) {
    const value = await this.repository.load(sid);
    if (!value) {
      return;
    }

    const now = Date.now();
    const deadline = Math.min(now + idleSeconds * 1000, value.issuedAt + lifetimeMs);
    const maxAge = Math.floor((deadline - now) / 1000);
    if (maxAge < 1 || !(await this.repository.renew(sid, deadline))) {
      return;
    }
    return maxAge;
  }

  public revoke(sid: string) {
    return this.repository.revoke(sid);
  }

  public async begin(returnTo: string, deletion?: string) {
    // state связывает ответ Яндекса с попыткой входа, а binding в cookie — с браузером.
    // verifier нужен серверу для обмена кода по PKCE.
    const state = token();
    const binding = token();
    const verifier = token();
    await this.repository.createAttempt({
      state,
      binding,
      value: { verifier, returnTo, deletion },
      seconds: attemptSeconds
    });
    return { state, binding, verifier };
  }

  public consume(state: string, binding: string) {
    return this.repository.consume(state, binding);
  }

  public async grant(binding: string) {
    const grant = token();
    await this.repository.grant(binding, grant, attemptSeconds);
    return grant;
  }

  public consumeGrant(binding: string, grant: string) {
    return this.repository.consumeGrant(binding, grant);
  }
}
