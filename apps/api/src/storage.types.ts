import type { createStorage } from './storage.ts';

export type StorageMode = 'local' | 'server';

export type Storage = Readonly<ReturnType<typeof createStorage>>;
