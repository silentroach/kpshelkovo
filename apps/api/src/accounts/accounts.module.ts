import { Module } from '@nestjs/common';

import { AccountsRepository } from './accounts.repository.ts';
import { AccountsService } from './accounts.service.ts';

@Module({ providers: [AccountsRepository, AccountsService], exports: [AccountsService] })
export class AccountsModule {}
