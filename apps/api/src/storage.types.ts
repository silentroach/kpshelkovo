import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export type StorageMode = 'local' | 'server';

export type DatabaseTransaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];
