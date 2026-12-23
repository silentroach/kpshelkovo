import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Redis } from 'ioredis';
import type { Pool } from 'pg';

import { password } from './secret.ts';
import type { Storage, StorageMode } from './storage.types.ts';

const host = '127.0.0.1';
// Соединение и запрос делят двухсекундный бюджет поровну.
const timeout = 1000;

export const createStorage = (pool: Pool, mode: StorageMode, valkeyPassword?: string): Storage => {
  const config = password.safeParse(valkeyPassword);
  if (!config.success) {
    throw new Error('Проверьте пароль Valkey');
  }

  const db = drizzle(pool);
  const valkey = new Redis({
    ...(mode === 'server' ? { path: '/run/valkey/valkey.sock' } : { host, port: 16379 }),
    username: 'api',
    password: config.data,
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
  let disconnected = false;
  valkey.on('error', () => {
    if (!disconnected) {
      console.warn('Valkey: ошибка соединения');
    }
    disconnected = true;
  });
  valkey.on('ready', () => {
    disconnected = false;
  });

  return {
    db,
    valkey,
    async check() {
      await Promise.all([db.execute(sql`SELECT 1`), valkey.ping()]);
    },
    close() {
      valkey.disconnect();
    }
  };
};
