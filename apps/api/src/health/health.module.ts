import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.ts';
import { ValkeyModule } from '../valkey/valkey.module.ts';
import { HealthController } from './health.controller.ts';

@Module({ imports: [DatabaseModule, ValkeyModule], controllers: [HealthController] })
export class HealthModule {}
