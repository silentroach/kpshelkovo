import { bootstrap, listen } from './app.ts';
import type { StorageMode } from './storage.types.ts';

export const startStorageApp = async (mode: StorageMode) => {
  const app = await bootstrap(mode, process.env);
  await listen(app, mode === 'local');
};
