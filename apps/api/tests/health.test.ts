import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { okResponseSchema, unavailableResponseSchema } from '@shelkovo/api-contracts';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { expect, test, vi } from 'vitest';

import { ApiModule } from '../src/api/api.module.ts';
import { configureApp, createApp } from '../src/app.ts';

const get = (url: string, path: string) => fetch(`${url}/api/${path}`, { redirect: 'error' });

const healthApp = async (env?: NodeJS.ProcessEnv) => {
  const pool = { query: vi.fn(async () => ({})), end: vi.fn() };
  const valkey = {
    connect: vi.fn(async () => {}),
    ping: vi.fn(async () => 'PONG'),
    disconnect: vi.fn()
  };
  const module = await Test.createTestingModule({
    imports: [
      ApiModule.register('local', {
        API_PG_PASSWORD: 'a'.repeat(64),
        API_VALKEY_PASSWORD: 'b'.repeat(64),
        ...env
      })
    ]
  })
    .overrideProvider(Pool)
    .useValue(pool)
    .overrideProvider(Redis)
    .useValue(valkey)
    .compile();
  const app = configureApp(
    module.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
  );
  return { app, pool, valkey };
};

const expectOk = async (response: Response) => {
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  okResponseSchema.parse(await response.json());
};

test('при ошибке конфигурации PostgreSQL подключение к Valkey не начинается', async () => {
  using connect = vi.spyOn(Redis.prototype, 'connect').mockResolvedValue(undefined);
  await expect(
    Test.createTestingModule({
      imports: [ApiModule.register('local', { API_VALKEY_PASSWORD: 'b'.repeat(64) })]
    }).compile()
  ).rejects.toThrow('Проверьте пароль PostgreSQL');
  expect(connect).not.toHaveBeenCalled();
});

test('при включённом входе неполные настройки и ошибочный origin останавливают запуск', async () => {
  for (const origin of [undefined, 'invalid-private-origin', 'http://site.example']) {
    await expect(
      healthApp({
        API_YANDEX_ENABLED: 'true',
        API_YANDEX_CLIENT_ID: 'local',
        API_YANDEX_CLIENT_SECRET: 'private',
        API_SITE_ORIGIN: origin
      })
    ).rejects.toThrow(/^Проверьте настройки входа через Яндекс ID$/);
  }
});

test('при обычном запуске служебные маршруты недоступны', async ({ onTestFinished }) => {
  const app = await createApp();
  onTestFinished(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();

  for (const path of ['health/live', 'health/ready']) {
    expect((await get(url, path)).status).toBe(404);
  }
});

test('только ready зависит от хранилищ и замечает их восстановление', async () => {
  const { app, pool, valkey } = await healthApp();
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    for (const path of ['auth/login', 'auth/callback', 'deletion/verify', 'deletion']) {
      expect((await fetch(`${url}/api/v1/${path}`, { method: 'POST' })).status).toBe(404);
    }
    expect((await fetch(`${url}/api/v1/deletion`, { method: 'DELETE' })).status).toBe(404);
    for (const path of [
      'v1/health/live',
      'v1/health/ready',
      'ping',
      'v1/session',
      'v1/profile',
      'v1/auth/callback'
    ]) {
      expect((await get(url, path)).status).toBe(404);
    }

    await expectOk(await get(url, 'health/live'));
    await expectOk(await get(url, 'health/ready'));
    pool.query.mockRejectedValueOnce(new Error('storage-secret'));
    const failed = await get(url, 'health/ready');
    expect(failed.status).toBe(503);
    expect(failed.headers.get('cache-control')).toBe('no-store');
    expect([...failed.headers.values()].join()).not.toContain('storage-secret');
    const body: unknown = await failed.json();
    unavailableResponseSchema.parse(body);
    expect(body).toEqual({ status: 'unavailable' });

    await expectOk(await get(url, 'health/live'));
    await expectOk(await get(url, 'v1/ping'));
    valkey.ping.mockRejectedValueOnce(new Error('valkey unavailable'));
    expect((await get(url, 'health/ready')).status).toBe(503);
    valkey.ping.mockImplementationOnce(() => Promise.withResolvers<string>().promise);
    const timeout = await get(url, 'health/ready');
    expect(timeout.status).toBe(503);
    await expectOk(await get(url, 'health/ready'));
    expect(pool.query).toHaveBeenCalledTimes(5);
    expect(valkey.ping).toHaveBeenCalledTimes(5);
    expect(pool.end).not.toHaveBeenCalled();
    expect(valkey.disconnect).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
  expect(pool.end).toHaveBeenCalledOnce();
  expect(valkey.disconnect).toHaveBeenCalledOnce();
});
