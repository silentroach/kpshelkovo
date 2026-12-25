import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.ts';
import { AccountsRepository } from './accounts.repository.ts';
import { AccountsService } from './accounts.service.ts';

@Module({
  imports: [DatabaseModule],
  providers: [AccountsRepository, AccountsService],
  exports: [AccountsService, AccountsRepository]
})
export class AccountsModule {}
