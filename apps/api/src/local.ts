import { createStorageApp } from './storage-app.ts';
import { createStorage } from './storage.ts';

const app = await createStorageApp(createStorage(process.env));
app.enableShutdownHooks();
await app.listen(3000, '127.0.0.1');
