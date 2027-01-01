import { Module } from '@nestjs/common';
import { ConfigModule, registerAs } from '@nestjs/config';
import type { PoolConfig } from 'pg';

import { DatabaseModule } from '../database/database.module.ts';
import { ReviewService } from '../ownership/review.service.ts';
import { secret } from '../secret.ts';

const cliDatabase = registerAs('database', (): PoolConfig => ({
  host: '/run/postgresql',
  database: 'kps',
  user: 'cli',
  password: secret('cli-pg'),
  max: 1,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000
}));

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      load: [cliDatabase]
    }),
    DatabaseModule
  ],
  providers: [ReviewService]
})
export class CliModule {}
