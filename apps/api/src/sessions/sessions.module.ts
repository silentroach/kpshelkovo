import { Module } from '@nestjs/common';

import { ValkeyModule } from '../valkey/valkey.module.ts';
import { SessionsRepository } from './sessions.repository.ts';
import { SessionsService } from './sessions.service.ts';

@Module({
  imports: [ValkeyModule],
  providers: [SessionsRepository, SessionsService],
  exports: [SessionsService]
})
export class SessionsModule {}
