import { Controller, Get, Header, HttpException, HttpStatus, Inject } from '@nestjs/common';
import type { okResponseSchema, unavailableResponseSchema } from '@shelkovo/api-contracts';
import type { z } from 'zod';

import type { StorageCheck } from '../storage.types.ts';
import { storageCheckToken } from '../storage/storage.module.ts';

@Controller('health')
export class HealthController {
  public constructor(@Inject(storageCheckToken) private readonly checkStorage: StorageCheck) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  public live(): z.infer<typeof okResponseSchema> {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  public async ready(): Promise<z.infer<typeof okResponseSchema>> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Таймаут проверки')), 2000);
    });
    try {
      await Promise.race([this.checkStorage(), deadline]);
    } catch {
      const body: z.infer<typeof unavailableResponseSchema> = { status: 'unavailable' };
      throw new HttpException(body, HttpStatus.SERVICE_UNAVAILABLE);
    } finally {
      clearTimeout(timer);
    }
    return this.live();
  }
}
