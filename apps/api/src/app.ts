import 'reflect-metadata';
import { Module, VersioningType, type DynamicModule } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

import { ApiModule } from './api/api.module.ts';
import { httpConfig } from './config/config.ts';

@Module({})
class AppModule {}

export const bootstrap = async (storage?: DynamicModule, env?: NodeJS.ProcessEnv) => {
  const app = await NestFactory.create<NestFastifyApplication>(
    { module: AppModule, imports: [ApiModule.register(storage, env)] },
    new FastifyAdapter(),
    { abortOnError: false }
  );
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  return app;
};

export const createApp = () => bootstrap();

export const listen = async (app: NestFastifyApplication, local = false) => {
  app.enableShutdownHooks();
  const { host } = app.get<ReturnType<typeof httpConfig>>(httpConfig.KEY);
  await app.listen(3000, local ? '127.0.0.1' : host);
};
