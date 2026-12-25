import { Controller, Get, Header } from '@nestjs/common';
import type { okResponseSchema } from '@shelkovo/api-contracts';
import type { z } from 'zod';

/** Позволяет проверить доступность API снаружи без входа и обращения к хранилищам. */
@Controller({ path: 'ping', version: '1' })
export class PingController {
  /** Скрипт развёртывания проверяет публичный адрес API перед подтверждением выпуска и после отката. */
  @Get()
  @Header('Cache-Control', 'no-store')
  public ping(): z.infer<typeof okResponseSchema> {
    return { status: 'ok' };
  }
}
