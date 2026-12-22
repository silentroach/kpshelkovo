import { createApp, listen } from './app.ts';

await listen(await createApp());
