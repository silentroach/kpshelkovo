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

export const storageToken = Symbol('storage');

@Global()
@Module({})
export class StorageModule implements OnApplicationShutdown {
  constructor(@Inject(storageToken) private readonly storage: Storage) {}

  static register(source: StorageMode | Storage): DynamicModule {
    if (typeof source !== 'string')
      return {
        module: StorageModule,
        providers: [{ provide: storageToken, useValue: source }],
        exports: [storageToken]
      };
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
      ],
      exports: [storageToken]
    };
  }

  onApplicationShutdown() {
    return this.storage.close();
  }
}
