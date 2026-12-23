import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Pool } from 'pg';

@Injectable()
export class CleanupService implements OnModuleInit {
  public constructor(@Inject(Pool) private readonly pool: Pool) {}

  public onModuleInit(): Promise<void> {
    return this.cleanup();
  }

  @Cron(CronExpression.EVERY_HOUR, { waitForCompletion: true })
  public async cleanup(): Promise<void> {
    try {
      const { rows } = await this.pool.query('select * from app.cleanup()');
      console.log('cleanup ok', rows[0]);
    } catch {
      // Nest перехватывает ошибки @Cron. Завершаем процесс, чтобы systemd повторил запуск.
      console.error('Не удалось выполнить очистку');
      process.exit(1);
    }
  }
}
