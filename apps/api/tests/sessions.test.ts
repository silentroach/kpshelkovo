import { createHash } from 'node:crypto';

import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';

import { valkeyConfig } from '../src/config/config.ts';
import { SessionsModule } from '../src/sessions/sessions.module.ts';
import { SessionsRepository } from '../src/sessions/sessions.repository.ts';
import { SessionsService } from '../src/sessions/sessions.service.ts';
import { storageEnv } from './storage-env.ts';

const day = 86400;
const keyFor = (sid: string) => `as:${createHash('sha256').update(sid).digest('hex')}`;

test('ошибка Valkey не подменяется отсутствием сессии или попытки', async () => {
  const redis = new Redis({ lazyConnect: true });
  const sessions = new SessionsService(new SessionsRepository(redis));
  const failure = new Error('Valkey unavailable');
  using _get = vi.spyOn(redis, 'get').mockRejectedValue(failure);
  using _getdel = vi.spyOn(redis, 'getdel').mockRejectedValue(failure);
  await expect(sessions.read('sid')).rejects.toBe(failure);
  await expect(sessions.renew('sid')).rejects.toBe(failure);
  await expect(sessions.consume('state', 'binding')).rejects.toBe(failure);
});

describe.runIf(process.env.RUN_STORAGE_TESTS === '1')('сессии в локальном Valkey', () => {
  let module: TestingModule;
  let redis: Redis;
  let sessions: SessionsService;

  beforeAll(async () => {
    const { API_VALKEY_PASSWORD } = storageEnv();
    module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [valkeyConfig('local', { API_VALKEY_PASSWORD })]
        }),
        SessionsModule
      ]
    }).compile();
    await module.init();
    redis = module.get(Redis);
    sessions = module.get(SessionsService);
    await vi.waitFor(() => expect(redis.status).toBe('ready'), { timeout: 2000 });
  });

  afterAll(() => module?.close());

  test('одно разрешение можно использовать ровно один раз', async () => {
    const grant = await sessions.grant('binding');
    const consume = () => sessions.consumeGrant('binding', grant);
    expect((await Promise.all([consume(), consume()])).sort()).toEqual([false, true]);
  });

  test('два входа выдают независимые секреты и отдельные ключи', async ({ onTestFinished }) => {
    const first = await sessions.issue('a', 0);
    onTestFinished(async () => {
      await sessions.revoke(first.sid);
    });
    const second = await sessions.issue('a', 0);
    onTestFinished(async () => {
      await sessions.revoke(second.sid);
    });
    const secrets = [first.sid, first.csrfToken, second.sid, second.csrfToken];
    expect(new Set(secrets).size).toBe(4);
    z.array(z.base64url().length(43)).parse(secrets);
    expect(await redis.get(keyFor(first.sid))).not.toContain(first.sid);
    expect(await sessions.revoke(first.sid)).toBe(true);
    expect(await sessions.read(first.sid)).toBeUndefined();
    expect(await sessions.read(second.sid)).toEqual({
      id: 'a',
      version: 0,
      csrfToken: second.csrfToken
    });
  });

  test('продление ограничено 30 днями и 90 днями со входа', async ({ onTestFinished }) => {
    const { sid, maxAge } = await sessions.issue('b', 1);
    onTestFinished(async () => {
      await sessions.revoke(sid);
    });
    const key = keyFor(sid);
    expect(maxAge).toBe(30 * day);
    // Часы контейнера и хоста расходятся; точную границу проверяем у PEXPIREAT.
    expect(await redis.pttl(key)).to.be.within((maxAge - 2) * 1000, (maxAge + 2) * 1000);
    await redis.pexpireat(key, Date.now() + 10000);
    expect(await sessions.renew(sid)).toBe(maxAge);
    expect(await redis.pttl(key)).to.be.within((maxAge - 2) * 1000, (maxAge + 2) * 1000);

    const raw = z.string().parse(await redis.get(key));
    const { issuedAt } = z.object({ issuedAt: z.int() }).parse(JSON.parse(raw));
    const deadline = issuedAt + 90 * day * 1000;
    using expire = vi.spyOn(redis, 'pexpireat');
    using now = vi.spyOn(Date, 'now').mockReturnValue(deadline - 1500);
    expect(await sessions.renew(sid)).toBe(1);
    expect(expire).toHaveBeenCalledWith(key, deadline);
    now.mockReturnValue(deadline);
    expect(await sessions.read(sid)).toBeUndefined();
    expect(await sessions.renew(sid)).toBeUndefined();
  });

  test('после истечения срока бездействия ключ нельзя продлить', async () => {
    const { sid } = await sessions.issue('idle', 1);
    await redis.pexpireat(keyFor(sid), Date.now() - 10000);
    expect(await sessions.read(sid)).toBeUndefined();
    expect(await sessions.renew(sid)).toBeUndefined();
  });

  test('выход между чтением и продлением окончателен', async () => {
    const { sid } = await sessions.issue('c', 1);
    const get = redis.get.bind(redis);
    using _read = vi.spyOn(redis, 'get').mockImplementationOnce(async (key) => {
      const value = await get(key);
      await sessions.revoke(sid);
      return value;
    });
    expect(await sessions.renew(sid)).toBeUndefined();
    expect(await sessions.read(sid)).toBeUndefined();
  });

  test('чужой браузер не расходует попытку, из двух callback успешен один', async () => {
    const { state, binding, verifier } = await sessions.begin('/profile/');
    expect(new Set([state, binding, verifier]).size).toBe(3);
    expect(await sessions.consume(state, state)).toBeUndefined();
    const results = await Promise.all([
      sessions.consume(state, binding),
      sessions.consume(state, binding)
    ]);
    expect(results.filter(Boolean)).toEqual([{ verifier, returnTo: '/profile/' }]);
    expect(await sessions.consume(state, binding)).toBeUndefined();
  });

  test('попытка живёт 10 минут, после её потери можно начать заново', async () => {
    const { state, binding } = await sessions.begin('/profile/');
    const hash = createHash('sha256')
      .update(JSON.stringify([state, binding]))
      .digest('hex');
    const key = `aa:${hash}`;
    expect(await redis.pttl(key)).to.be.within(598000, 600000);
    await redis.del(key);
    expect(await sessions.consume(state, binding)).toBeUndefined();
    const next = await sessions.begin('/profile/');
    expect(await sessions.consume(next.state, next.binding)).toEqual({
      verifier: next.verifier,
      returnTo: '/profile/'
    });
  });
});
