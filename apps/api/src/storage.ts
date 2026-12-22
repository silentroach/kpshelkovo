import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import { z } from 'zod';

import type { Storage } from './storage.types.ts';

const password = z.string().regex(/^[0-9a-f]{64}$/);
const credentials = z.object({ API_PG_PASSWORD: password, API_VALKEY_PASSWORD: password });
const host = '127.0.0.1';
// Соединение и запрос делят двухсекундный бюджет поровну.
const timeout = 1000;

export const createStorage = (env: NodeJS.ProcessEnv): Storage => {
  const config = credentials.safeParse(env);
  if (!config.success) {
    throw new Error('Проверьте API_PG_PASSWORD и API_VALKEY_PASSWORD в apps/api/.env');
  }

  const pool = new Pool({
    host,
    port: 15432,
    database: 'kps',
    user: 'api',
    password: config.data.API_PG_PASSWORD,
    max: 2,
    connectionTimeoutMillis: timeout,
    query_timeout: timeout
  });
  const db = drizzle(pool);
  const valkey = new Redis({
    host,
    port: 16379,
    username: 'api',
    password: config.data.API_VALKEY_PASSWORD,
    protocol: 2,
    disableClientInfo: true,
    enableReadyCheck: false,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    connectTimeout: timeout,
    socketTimeout: timeout,
    commandTimeout: timeout
  });

  // Ошибки фоновых соединений могут содержать параметры подключения.
  pool.on('error', () => console.warn('PostgreSQL: соединение потеряно'));
  let disconnected = false;
  valkey.on('error', () => {
    if (!disconnected) console.warn('Valkey: ошибка соединения');
    disconnected = true;
  });
  valkey.on('ready', () => {
    disconnected = false;
  });

  return {
    async check() {
      await Promise.all([db.execute(sql`SELECT 1`), valkey.ping()]);
    },
    async close() {
      valkey.disconnect();
      await pool.end();
    }
  };
};
