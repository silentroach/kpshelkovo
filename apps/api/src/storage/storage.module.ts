import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown
} from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';
import { Pool } from 'pg';

import { apiDatabaseConfig, valkeyConfig } from '../config/config.ts';
import { DatabaseModule } from '../database/database.module.ts';
import { createStorage } from '../storage.ts';
import type { Storage, StorageMode } from '../storage.types.ts';

const storageToken = Symbol('storage');
export const databaseToken = Symbol('database');
export const valkeyToken = Symbol('valkey');
export const storageCheckToken = Symbol('storageCheck');

@Global()
@Module({
  providers: [
    {
      provide: databaseToken,
      inject: [storageToken],
      useFactory: (storage: Storage) => storage.db
    },
    {
      provide: valkeyToken,
      inject: [storageToken],
      useFactory: (storage: Storage) => storage.valkey
    },
    {
      provide: storageCheckToken,
      inject: [storageToken],
      useFactory: (storage: Storage) => () => storage.check()
    }
  ],
  exports: [databaseToken, valkeyToken, storageCheckToken]
})
export class StorageModule implements OnApplicationShutdown {
  public constructor(@Inject(storageToken) private readonly storage: Storage) {}

  public static register(
    source: StorageMode | Storage,
    env: NodeJS.ProcessEnv = process.env
  ): DynamicModule {
    if (typeof source !== 'string') {
      return {
        module: StorageModule,
        providers: [{ provide: storageToken, useValue: source }]
      };
    }
    const config = valkeyConfig(source, env);
    return {
      module: StorageModule,
      imports: [
        DatabaseModule.forRoot(apiDatabaseConfig(source, env)),
        ConfigModule.forFeature(config)
      ],
      providers: [
        {
          provide: storageToken,
          inject: [Pool, config.KEY],
          useFactory: (pool: Pool, credentials: ConfigType<typeof config>): Storage =>
            createStorage(pool, source, credentials.API_VALKEY_PASSWORD)
        }
      ]
    };
  }

  public onApplicationShutdown() {
    return this.storage.close();
  }
}
