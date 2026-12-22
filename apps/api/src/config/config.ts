import { registerAs } from '@nestjs/config';
import { z } from 'zod';

import { secret } from '../secret.ts';
import type { StorageMode } from '../storage.types.ts';

export const httpConfig = registerAs('http', () => ({ host: process.env.API_HOST ?? '127.0.0.1' }));

export const storageConfig = (mode: StorageMode) =>
  registerAs('storage', () => ({
    API_PG_PASSWORD: mode === 'local' ? process.env.API_PG_PASSWORD : secret('api-pg'),
    API_VALKEY_PASSWORD: mode === 'local' ? process.env.API_VALKEY_PASSWORD : secret('api-valkey')
  }));

const schema = z.object({
  API_YANDEX_ENABLED: z.literal('true'),
  API_YANDEX_CLIENT_ID: z.string().trim().min(1),
  API_YANDEX_CLIENT_SECRET: z.string().trim().min(1),
  API_SITE_ORIGIN: z
    .url({ protocol: /^https$/ })
    .refine((value) => URL.parse(value)?.origin === value)
});

const authConfigFor = (env: NodeJS.ProcessEnv) =>
  registerAs('auth', () => {
    const config = schema.safeParse(env);
    if (!config.success) {
      throw new Error('Проверьте настройки входа через Яндекс ID');
    }
    return {
      origin: config.data.API_SITE_ORIGIN,
      clientId: config.data.API_YANDEX_CLIENT_ID,
      clientSecret: config.data.API_YANDEX_CLIENT_SECRET
    };
  });

export const authConfig = authConfigFor(process.env);

export const enabledAuthConfig = (env: NodeJS.ProcessEnv) => {
  if (env.API_YANDEX_ENABLED === undefined || env.API_YANDEX_ENABLED === 'false') {
    return;
  }
  return env === process.env ? authConfig : authConfigFor(env);
};
