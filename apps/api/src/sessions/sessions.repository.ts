import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { z } from 'zod';

import { valkeyToken } from '../storage/storage.module.ts';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const sessionKey = (sid: string) => `as:${digest(sid)}`;
const attemptKey = (state: string, binding: string) =>
  `aa:${digest(JSON.stringify([state, binding]))}`;

const secret = z.base64url().length(43);
const session = z.strictObject({
  id: z.string().min(1),
  version: z.int().nonnegative(),
  csrfToken: secret,
  issuedAt: z.int().positive()
});
const attempt = z.strictObject({ verifier: secret, returnTo: z.string().min(1) });

@Injectable()
export class SessionsRepository {
  public constructor(@Inject(valkeyToken) private readonly valkey: Redis) {}

  public async load(sid: string) {
    const raw = await this.valkey.get(sessionKey(sid));
    if (raw === null) {
      return;
    }
    return session.parse(JSON.parse(raw));
  }

  public async createSession(sid: string, value: z.input<typeof session>, deadline: number) {
    const data = JSON.stringify(session.parse(value));
    const saved = await this.valkey.set(sessionKey(sid), data, 'PXAT', deadline, 'NX');
    if (!saved) {
      throw new Error('Не удалось создать сессию');
    }
  }

  public async renew(sid: string, deadline: number) {
    // Если между GET и PEXPIREAT произошёл выход, ключ останется удалённым.
    return (await this.valkey.pexpireat(sessionKey(sid), deadline)) === 1;
  }

  public async revoke(sid: string) {
    return (await this.valkey.del(sessionKey(sid))) === 1;
  }

  public async createAttempt(input: {
    readonly state: string;
    readonly binding: string;
    readonly value: z.input<typeof attempt>;
    readonly seconds: number;
  }) {
    const key = attemptKey(input.state, input.binding);
    const data = JSON.stringify(attempt.parse(input.value));
    const saved = await this.valkey.set(key, data, 'EX', input.seconds, 'NX');
    if (!saved) {
      throw new Error('Не удалось создать попытку входа');
    }
  }

  public async consume(state: string, binding: string) {
    const raw = await this.valkey.getdel(attemptKey(state, binding));
    if (raw === null) {
      return;
    }
    return attempt.parse(JSON.parse(raw));
  }
}
