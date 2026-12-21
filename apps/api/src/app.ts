import 'reflect-metadata';
import { Controller, Get, Header, Module, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

@Controller({ path: 'ping', version: '1' })
class PingController {
  @Get()
  @Header('Cache-Control', 'no-store')
  ping() {
    return { status: 'ok' };
  }
}

@Module({ controllers: [PingController] })
class AppModule {}

export const createApp = async () => {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  return app;
};
