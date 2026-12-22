import { Controller, Get, Header, HttpException, HttpStatus, Inject, Module } from '@nestjs/common';
import { okResponseSchema, unavailableResponseSchema } from '@shelkovo/api-contracts';

import { createApp } from './app.ts';
import type { Storage } from './storage.types.ts';

const storageToken = Symbol('storage');

@Controller('health')
class HealthController {
  constructor(@Inject(storageToken) private readonly storage: Storage) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  live() {
    return okResponseSchema.parse({ status: 'ok' });
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Таймаут проверки')), 2000);
    });
    try {
      await Promise.race([this.storage.check(), deadline]);
    } catch {
      throw new HttpException(
        unavailableResponseSchema.parse({ status: 'unavailable' }),
        HttpStatus.SERVICE_UNAVAILABLE
      );
    } finally {
      clearTimeout(timer);
    }
    return this.live();
  }

  async onApplicationShutdown() {
    await this.storage.close();
  }
}

@Module({ controllers: [HealthController] })
class StorageModule {}

export const createStorageApp = (storage: Storage) =>
  createApp({ module: StorageModule, providers: [{ provide: storageToken, useValue: storage }] });
