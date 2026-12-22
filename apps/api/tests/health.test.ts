import { okResponseSchema, unavailableResponseSchema } from '@shelkovo/api-contracts';
import { expect, test, vi } from 'vitest';

import { createApp } from '../src/app.ts';
import { createLocalApp } from '../src/local-app.ts';

const get = (url: string, path: string) => fetch(`${url}/api/${path}`, { redirect: 'error' });

const expectOk = async (response: Response) => {
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  okResponseSchema.parse(await response.json());
};

test('при обычном запуске служебные маршруты недоступны', async ({ onTestFinished }) => {
  const app = await createApp();
  onTestFinished(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();

  for (const path of ['health/live', 'health/ready']) {
    expect((await get(url, path)).status).toBe(404);
  }
});

test('локально только ready зависит от хранилищ и замечает их восстановление', async () => {
  const check = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const close = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const app = await createLocalApp({ check, close });
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    for (const path of ['v1/health/live', 'v1/health/ready', 'ping']) {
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
