import type { PoolConfig } from 'pg';

import { secret } from '../secret.ts';

export const workerDatabaseConfig = (): PoolConfig => ({
  host: '/run/postgresql',
  database: 'kps',
  user: 'worker',
  password: secret('worker'),
  max: 1,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000
});
