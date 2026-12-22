import 'reflect-metadata';
import {
  Controller,
  Get,
  Header,
  Module,
  VersioningType,
  type DynamicModule
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { okResponseSchema } from '@shelkovo/api-contracts';

@Controller({ path: 'ping', version: '1' })
class PingController {
  @Get()
  @Header('Cache-Control', 'no-store')
  ping() {
    return okResponseSchema.parse({ status: 'ok' });
  }
}

@Module({ controllers: [PingController] })
class AppModule {}

export const createApp = async (localModule?: DynamicModule) => {
  const app = await NestFactory.create<NestFastifyApplication>(
    { module: AppModule, imports: localModule ? [localModule] : [] },
    new FastifyAdapter()
  );
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  return app;
};
