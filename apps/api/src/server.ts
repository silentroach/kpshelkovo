import { secret } from './secret.ts';
import { createStorageApp } from './storage-app.ts';
import { createStorage } from './storage.ts';

const storage = createStorage(
  { API_PG_PASSWORD: secret('api-pg'), API_VALKEY_PASSWORD: secret('api-valkey') },
  'server'
);
const app = await createStorageApp(storage);
app.enableShutdownHooks();
await app.listen(3000, process.env.API_HOST ?? '127.0.0.1');
