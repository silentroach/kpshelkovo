import { Controller, Get, Header, HttpException, HttpStatus, Inject } from '@nestjs/common';
import type { okResponseSchema, unavailableResponseSchema } from '@shelkovo/api-contracts';
import { Redis } from 'ioredis';
import { Pool } from 'pg';
import type { z } from 'zod';

/** Служебные проверки процесса API и хранилищ для запуска и обновления реплик. */
@Controller('health')
export class HealthController {
  public constructor(
    @Inject(Pool) private readonly pool: Pool,
    @Inject(Redis) private readonly valkey: Redis
  ) {}

  /** Podman периодически проверяет из контейнера, отвечает ли процесс API. */
  @Get('live')
  @Header('Cache-Control', 'no-store')
  public live(): z.infer<typeof okResponseSchema> {
    return { status: 'ok' };
  }

  /** При запуске реплики скрипт выпуска проверяет её связь с PostgreSQL и Valkey. */
  @Get('ready')
  @Header('Cache-Control', 'no-store')
  public async ready(): Promise<z.infer<typeof okResponseSchema>> {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Таймаут проверки')), 2000);
    });
    try {
      await Promise.race([
        Promise.all([this.pool.query('SELECT 1'), this.valkey.ping()]),
        deadline
      ]);
    } catch {
      const body: z.infer<typeof unavailableResponseSchema> = { status: 'unavailable' };
      throw new HttpException(body, HttpStatus.SERVICE_UNAVAILABLE);
    } finally {
      clearTimeout(timer);
    }
    return this.live();
  }
}
