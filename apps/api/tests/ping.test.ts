import { okResponseSchema } from '@shelkovo/api-contracts';
import { expect, test } from 'vitest';

import { createApp } from '../src/app.ts';

test('GET /api/v1/ping отвечает без авторизации и запрещает кеширование', async ({
  onTestFinished
}) => {
  const app = await createApp();
  onTestFinished(() => app.close());
  await app.listen(0, '127.0.0.1');

  const response = await fetch(`${await app.getUrl()}/api/v1/ping`, { redirect: 'error' });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  okResponseSchema.parse(await response.json());
});
