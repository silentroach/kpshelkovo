import { Module } from '@nestjs/common';

import { AccountsModule } from '../accounts/accounts.module.ts';
import { SessionsModule } from '../sessions/sessions.module.ts';
import { YandexModule } from '../yandex/yandex.module.ts';
import { AuthService } from './auth.service.ts';

@Module({
  imports: [AccountsModule, SessionsModule, YandexModule],
  providers: [AuthService],
  exports: [AuthService]
})
export class AuthModule {}
