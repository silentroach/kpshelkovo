import { Controller, Get, Header } from '@nestjs/common';
import type { okResponseSchema } from '@shelkovo/api-contracts';
import type { z } from 'zod';

@Controller({ path: 'ping', version: '1' })
export class PingController {
  @Get()
  @Header('Cache-Control', 'no-store')
  public ping(): z.infer<typeof okResponseSchema> {
    return { status: 'ok' };
  }
}
