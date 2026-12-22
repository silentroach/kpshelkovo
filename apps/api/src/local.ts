import { createLocalApp } from './local-app.ts';
import { createStorage } from './storage.ts';

const app = await createLocalApp(createStorage(process.env));
app.enableShutdownHooks();
await app.listen(3000, '127.0.0.1');
