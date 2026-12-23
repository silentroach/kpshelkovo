import { Module } from '@nestjs/common';

import { CleanupService } from './cleanup.service.ts';

@Module({ providers: [CleanupService] })
export class CleanupModule {}
