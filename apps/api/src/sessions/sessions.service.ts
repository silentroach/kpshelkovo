import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';

import type { Storage } from '../storage.types.ts';
import { storageToken } from '../storage/storage.module.ts';

export const attemptSeconds = 600;
const idleSeconds = 30 * 86400;
const lifetimeMs = 90 * 86400 * 1000;

const token = () => randomBytes(32).toString('base64url');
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
export class SessionsService {
  constructor(@Inject(storageToken) private readonly storage: Pick<Storage, 'valkey'>) {}

  private async load(key: string) {
    const raw = await this.storage.valkey.get(key);
    if (raw === null) return;
    return session.parse(JSON.parse(raw));
  }

  async issue(id: string, version: number) {
    const sid = token();
    const csrfToken = token();
    const issuedAt = Date.now();
    const value = session.parse({ id, version, csrfToken, issuedAt });
    const deadline = issuedAt + idleSeconds * 1000;
    const saved = await this.storage.valkey.set(
      sessionKey(sid),
      JSON.stringify(value),
      'PXAT',
      deadline,
      'NX'
    );
    if (!saved) throw new Error('Не удалось создать сессию');
    return { sid, csrfToken, maxAge: idleSeconds };
  }

  async read(sid: string) {
    const value = await this.load(sessionKey(sid));
    if (!value || value.issuedAt + lifetimeMs <= Date.now()) return;
    return { id: value.id, version: value.version, csrfToken: value.csrfToken };
  }

  async renew(sid: string) {
    const key = sessionKey(sid);
    const value = await this.load(key);
    if (!value) return;

    const now = Date.now();
    const deadline = Math.min(now + idleSeconds * 1000, value.issuedAt + lifetimeMs);
    const maxAge = Math.floor((deadline - now) / 1000);
    // Если между GET и PEXPIREAT произошёл выход, ключ останется удалённым.
    if (maxAge < 1 || !(await this.storage.valkey.pexpireat(key, deadline))) return;
    return maxAge;
  }

  async revoke(sid: string) {
    return (await this.storage.valkey.del(sessionKey(sid))) === 1;
  }

  async begin(returnTo: string) {
    const state = token();
    const binding = token();
    const verifier = token();
    const key = attemptKey(state, binding);
    const value = attempt.parse({ verifier, returnTo });
    const saved = await this.storage.valkey.set(
      key,
      JSON.stringify(value),
      'EX',
      attemptSeconds,
      'NX'
    );
    if (!saved) throw new Error('Не удалось создать попытку входа');
    return { state, binding, verifier };
  }

  async consume(state: string, binding: string) {
    const raw = await this.storage.valkey.getdel(attemptKey(state, binding));
    if (raw === null) return;
    return attempt.parse(JSON.parse(raw));
  }
}
