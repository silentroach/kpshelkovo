import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { Redis } from 'ioredis';

export type StorageMode = 'local' | 'server';

export type Database = NodePgDatabase;
export type DatabaseTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type StorageCheck = () => Promise<void>;

export interface Storage {
  readonly db: Database;
  readonly valkey: Redis;
  readonly check: StorageCheck;
  readonly close: () => Promise<void>;
}
