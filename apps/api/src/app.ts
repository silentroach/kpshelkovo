import 'reflect-metadata';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

import { ApiModule } from './api/api.module.ts';
import { httpConfig } from './config/config.ts';
import type { StorageMode } from './storage.types.ts';

export const configureApp = (app: NestFastifyApplication) => {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  return app;
};

export const bootstrap = async (mode?: StorageMode, env?: NodeJS.ProcessEnv) =>
  configureApp(
    await NestFactory.create<NestFastifyApplication>(
      ApiModule.register(mode, env),
      new FastifyAdapter(),
      { abortOnError: false }
    )
  );

export const createApp = () => bootstrap();

export const listen = async (app: NestFastifyApplication, local = false) => {
  app.enableShutdownHooks();
  const { host } = app.get<ReturnType<typeof httpConfig>>(httpConfig.KEY);
  await app.listen(3000, local ? '127.0.0.1' : host);
};
