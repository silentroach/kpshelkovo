import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { getConfigToken } from '@nestjs/config';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';

const createPool = (config: PoolConfig): Pool => {
  const pool = new Pool(config);
  pool.on('error', (): void => console.warn('PostgreSQL: соединение потеряно'));
  return pool;
};

@Module({
  providers: [
    { provide: Pool, inject: [getConfigToken('database')], useFactory: createPool },
    { provide: NodePgDatabase, inject: [Pool], useFactory: (pool: Pool) => drizzle(pool) }
  ],
  exports: [Pool, NodePgDatabase]
})
export class DatabaseModule implements OnApplicationShutdown {
  public constructor(@Inject(Pool) private readonly pool: Pool) {}

  public onApplicationShutdown(): Promise<void> {
    return this.pool.end();
  }
}
