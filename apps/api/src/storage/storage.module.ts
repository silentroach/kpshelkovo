import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown
} from '@nestjs/common';
import { ConfigModule, type ConfigType } from '@nestjs/config';

import { storageConfig } from '../config/config.ts';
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

  public static register(source: StorageMode | Storage): DynamicModule {
    if (typeof source !== 'string') {
      return {
        module: StorageModule,
        providers: [{ provide: storageToken, useValue: source }]
      };
    }
    const config = storageConfig(source);
    return {
      module: StorageModule,
      imports: [ConfigModule.forFeature(config)],
      providers: [
        {
          provide: storageToken,
          inject: [config.KEY],
          useFactory: (credentials: ConfigType<typeof config>) => createStorage(credentials, source)
        }
      ]
    };
  }

  public onApplicationShutdown() {
    return this.storage.close();
  }
}
