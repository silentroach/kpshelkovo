import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';

import { WorkerModule } from './worker.module.ts';

export async function startWorker(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule.register(), {
    logger: false
  });
  app.enableShutdownHooks();
}
