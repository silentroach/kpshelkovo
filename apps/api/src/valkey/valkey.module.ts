import { Inject, Module, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { getConfigToken, type ConfigType } from '@nestjs/config';
import { Redis } from 'ioredis';

import type { valkeyConfig } from '../config/config.ts';

const host = '127.0.0.1';
// Соединение и запрос делят двухсекундный бюджет поровну.
const timeout = 1000;

const createValkey = ({ mode, password }: ConfigType<ReturnType<typeof valkeyConfig>>): Redis => {
  const valkey = new Redis({
    ...(mode === 'server' ? { path: '/run/valkey/valkey.sock' } : { host, port: 16379 }),
    username: 'api',
    password,
    lazyConnect: true,
    protocol: 2,
    disableClientInfo: true,
    enableReadyCheck: false,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    connectTimeout: timeout,
    socketTimeout: timeout,
    commandTimeout: timeout
  });

  // Ошибки фоновых соединений могут содержать параметры подключения.
  let disconnected = false;
  valkey.on('error', () => {
    if (!disconnected) {
      console.warn('Valkey: ошибка соединения');
    }
    disconnected = true;
  });
  valkey.on('ready', () => {
    disconnected = false;
  });

  return valkey;
};

@Module({
  providers: [{ provide: Redis, inject: [getConfigToken('valkey')], useFactory: createValkey }],
  exports: [Redis]
})
export class ValkeyModule implements OnModuleInit, OnApplicationShutdown {
  public constructor(@Inject(Redis) private readonly valkey: Redis) {}

  public onModuleInit(): void {
    // Начинаем после проверки конфигурации. Ошибки получает обработчик error, live не ждёт Valkey.
    void this.valkey.connect().catch(() => {});
  }

  public onApplicationShutdown(): void {
    this.valkey.disconnect();
  }
}
