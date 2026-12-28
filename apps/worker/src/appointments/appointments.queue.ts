import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import type { Env } from '../env.js';
import { codeOf } from '../code-of.js';
import { AppointmentsService } from './appointments.service.js';

export const QUEUE = 'appointments';
const SETTLE = 'settle';
const EVERY_MINUTE = 60_000;

/** Runs the jobs around appointments, once for all workers together. */
@Injectable()
export class AppointmentsQueue implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AppointmentsQueue.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly appointments: AppointmentsService,
  ) {}

  /** After RedisService has checked that Redis is there. */
  async onApplicationBootstrap(): Promise<void> {
    const url = this.config.get('REDIS_URL', { infer: true });
    // Null: a worker waits for Redis to come back instead of giving up.
    const connection = { url, maxRetriesPerRequest: null };
    this.queue = new Queue(QUEUE, { connection });
    this.worker = new Worker(QUEUE, () => this.appointments.settleDue(new Date()), {
      connection,
    });
    this.queue.on('error', (error) => this.logger.error(`Queue: ${codeOf(error)}`));
    this.worker.on('error', (error) => this.logger.error(`Worker: ${codeOf(error)}`));
    this.worker.on('failed', (_job, error) => this.logger.error(`Job failed: ${codeOf(error)}`));
    // The ID is always the same, so a restart changes the schedule and adds no second one.
    await this.queue.upsertJobScheduler(
      SETTLE,
      { every: EVERY_MINUTE },
      { name: SETTLE, opts: { removeOnComplete: true, removeOnFail: 100 } },
    );
    this.logger.log('Looking for due appointments every minute');
  }

  async onApplicationShutdown(): Promise<void> {
    // Finishes the job that is running.
    await this.worker?.close();
    await this.queue?.close();
  }
}
