import { okResponseSchema, unavailableResponseSchema } from '@shelkovo/api-contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Redis } from 'ioredis';
import { expect, test, vi } from 'vitest';

import { createApp } from '../src/app.ts';
import { createStorageApp } from '../src/storage-app.ts';

const get = (url: string, path: string) => fetch(`${url}/api/${path}`, { redirect: 'error' });

const healthStorage = () => ({
  check: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  close: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  db: drizzle.mock(),
  valkey: new Redis({ lazyConnect: true })
});

const expectOk = async (response: Response) => {
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  okResponseSchema.parse(await response.json());
};

test('при включённом входе неполные настройки и ошибочный origin останавливают запуск', async () => {
  const storage = healthStorage();
  for (const origin of [undefined, 'invalid-private-origin', 'http://site.example']) {
    await expect(
      createStorageApp(storage, {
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
  const storage = healthStorage();
  const { check, close } = storage;
  const app = await createStorageApp(storage);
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
    check.mockRejectedValue(new Error('storage-secret'));
    const failed = await get(url, 'health/ready');
    expect(failed.status).toBe(503);
    expect(failed.headers.get('cache-control')).toBe('no-store');
    expect([...failed.headers.values()].join()).not.toContain('storage-secret');
    const body: unknown = await failed.json();
    unavailableResponseSchema.parse(body);
    expect(body).toEqual({ status: 'unavailable' });

    await expectOk(await get(url, 'health/live'));
    await expectOk(await get(url, 'v1/ping'));
    check.mockImplementationOnce(() => Promise.withResolvers<void>().promise);
    const timeout = await get(url, 'health/ready');
    expect(timeout.status).toBe(503);
    check.mockResolvedValue(undefined);
    await expectOk(await get(url, 'health/ready'));
    expect(check).toHaveBeenCalledTimes(4);
    expect(close).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
  expect(close).toHaveBeenCalledOnce();
});
