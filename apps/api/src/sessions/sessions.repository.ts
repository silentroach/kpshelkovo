import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { z } from 'zod';

import { valkeyToken } from '../storage/storage.module.ts';
import { attempt, session } from './sessions.schemas.ts';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const sessionKey = (sid: string) => `as:${digest(sid)}`;
const attemptKey = (state: string, binding: string) =>
  `aa:${digest(JSON.stringify([state, binding]))}`;

const grantKey = (binding: string, grant: string) => `aa:delete:${digest(binding + grant)}`;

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

  public async grant(binding: string, grant: string, seconds: number) {
    if (!(await this.valkey.set(grantKey(binding, grant), '1', 'EX', seconds, 'NX'))) {
      throw new Error('Не удалось сохранить подтверждение');
    }
  }

  public async consumeGrant(binding: string, grant: string) {
    return (await this.valkey.getdel(grantKey(binding, grant))) === '1';
  }
}
