import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import { CleanupModule } from './cleanup/cleanup.module.ts';
import { workerDatabaseConfig } from './config/worker.config.ts';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      load: [workerDatabaseConfig]
    }),
    ScheduleModule.forRoot(),
    CleanupModule
  ]
})
export class WorkerModule {}
