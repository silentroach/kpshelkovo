import { readFileSync } from 'node:fs';

import { z } from 'zod';

export const password = z.string().regex(/^[0-9a-f]{64}$/);

export const secret = (name: 'api-pg' | 'api-valkey' | 'migrator' | 'worker' | 'cli-pg') => {
  const value = readFileSync(`/run/secrets/${name}`, 'utf8').trim();
  if (!password.safeParse(value).success) {
    throw new Error(`Некорректный секрет: ${name}`);
  }
  return value;
};
