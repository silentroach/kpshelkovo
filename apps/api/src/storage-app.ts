import { bootstrap, listen } from './app.ts';
import type { Storage, StorageMode } from './storage.types.ts';
import { StorageModule } from './storage/storage.module.ts';

export const createStorageApp = (storage: Storage, env?: NodeJS.ProcessEnv) =>
  bootstrap(StorageModule.register(storage), env);

export const startStorageApp = async (mode: StorageMode) => {
  const app = await bootstrap(StorageModule.register(mode), process.env);
  await listen(app, mode === 'local');
};
