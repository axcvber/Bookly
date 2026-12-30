import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../env.js';

/** The API only adds jobs. The worker runs them. */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connection: {
          url: config.get('REDIS_URL', { infer: true }),
          // When Redis goes away, adding a job fails at once instead of holding up a
          // request. If it was never there, BullMQ waits for it, so add() needs its own limit.
          ...{ connectTimeout: 2000, commandTimeout: 500 },
          ...{ enableOfflineQueue: false, maxRetriesPerRequest: 0 },
          retryStrategy: (attempt: number) => Math.min(attempt * 200, 5000),
        },
        defaultJobOptions: { removeOnComplete: true, removeOnFail: 100 },
      }),
    }),
  ],
})
export class QueuesModule {}
