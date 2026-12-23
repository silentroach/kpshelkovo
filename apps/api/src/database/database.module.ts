import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown
} from '@nestjs/common';
import { Pool, type PoolConfig } from 'pg';

const createPool = (config: PoolConfig): Pool => {
  const pool = new Pool(config);
  pool.on('error', (): void => console.warn('PostgreSQL: соединение потеряно'));
  return pool;
};

@Global()
@Module({})
export class DatabaseModule implements OnApplicationShutdown {
  public constructor(@Inject(Pool) private readonly pool: Pool) {}

  public static forRoot(config: PoolConfig): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: Pool, useFactory: (): Pool => createPool(config) }],
      exports: [Pool]
    };
  }

  public onApplicationShutdown(): Promise<void> {
    return this.pool.end();
  }
}
