import { Module } from '@nestjs/common';

import { YandexService } from './yandex.service.ts';

@Module({
  providers: [YandexService],
  exports: [YandexService]
})
export class YandexModule {}
