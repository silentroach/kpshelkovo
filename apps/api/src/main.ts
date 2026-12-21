import { createApp } from './app.ts';

const app = await createApp();
app.enableShutdownHooks();
await app.listen(3000, process.env.API_HOST ?? '127.0.0.1');
