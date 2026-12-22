import { Module, type DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthModule } from '../auth/auth.module.ts';
import { enabledAuthConfig, httpConfig } from '../config/config.ts';
import { AccessGuard, LoginGuard } from './auth-access.ts';
import { HealthController } from './health.controller.ts';
import { LoginController } from './login.controller.ts';
import { PingController } from './ping.controller.ts';
import { SessionController } from './session.controller.ts';

@Module({ controllers: [PingController] })
export class ApiModule {
  public static register(storage?: DynamicModule, env: NodeJS.ProcessEnv = {}): DynamicModule {
    const auth = storage && enabledAuthConfig(env);
    const config = ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      load: auth ? [httpConfig, auth] : [httpConfig]
    });
    if (!storage) {
      return { module: ApiModule, imports: [config] };
    }
    if (!auth) {
      return { module: ApiModule, imports: [config, storage], controllers: [HealthController] };
    }
    return {
      module: ApiModule,
      imports: [config, storage, AuthModule],
      controllers: [HealthController, LoginController, SessionController],
      providers: [AccessGuard, LoginGuard]
    };
  }
}
