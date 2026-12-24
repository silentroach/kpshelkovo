import { Module, type DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthModule } from '../auth/auth.module.ts';
import {
  apiDatabaseConfig,
  enabledAuthConfig,
  httpConfig,
  valkeyConfig
} from '../config/config.ts';
import { HealthModule } from '../health/health.module.ts';
import type { StorageMode } from '../storage.types.ts';
import { AccessGuard, LoginGuard } from './auth-access.ts';
import { LoginController } from './login.controller.ts';
import { PingController } from './ping.controller.ts';
import { SessionController } from './session.controller.ts';

@Module({ controllers: [PingController] })
export class ApiModule {
  public static register(mode?: StorageMode, env: NodeJS.ProcessEnv = {}): DynamicModule {
    const auth = mode && enabledAuthConfig(env);
    const storage = mode ? [apiDatabaseConfig(mode, env), valkeyConfig(mode, env)] : [];
    const config = ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      load: [httpConfig, ...storage, ...(auth ? [auth] : [])]
    });
    if (!mode) {
      return { module: ApiModule, imports: [config] };
    }
    if (!auth) {
      return { module: ApiModule, imports: [config, HealthModule] };
    }
    return {
      module: ApiModule,
      imports: [config, HealthModule, AuthModule],
      controllers: [LoginController, SessionController],
      providers: [AccessGuard, LoginGuard]
    };
  }
}
