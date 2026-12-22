import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { secret } from './secret.ts';

const pool = new Pool({
  host: '/run/postgresql',
  database: 'kps',
  user: 'migrator',
  password: secret('migrator'),
  max: 1,
  connectionTimeoutMillis: 5000,
  lock_timeout: 5000,
  statement_timeout: 30000
});

try {
  await migrate(drizzle(pool), { migrationsFolder: './drizzle' });
} catch {
  console.error('Не удалось применить миграции PostgreSQL');
  process.exitCode = 1;
} finally {
  await pool.end();
}
