import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.ts';
import { CleanupService } from './cleanup.service.ts';

@Module({ imports: [DatabaseModule], providers: [CleanupService] })
export class CleanupModule {}
