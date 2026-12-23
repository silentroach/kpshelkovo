import { Module, type DynamicModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { CleanupModule } from './cleanup/cleanup.module.ts';
import { workerDatabaseConfig } from './config/worker.config.ts';
import { DatabaseModule } from './database/database.module.ts';

@Module({ imports: [ScheduleModule.forRoot(), CleanupModule] })
export class WorkerModule {
  public static register(): DynamicModule {
    return { module: WorkerModule, imports: [DatabaseModule.forRoot(workerDatabaseConfig())] };
  }
}
