import { OnWorkerEvent, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { codeOf } from '../code-of.js';

const EVERY_MINUTE = 60_000;

/** For every `@Processor()`. Logs what goes wrong, but never the text of an error. */
export abstract class JobProcessor extends WorkerHost {
  protected readonly logger = new Logger(this.constructor.name);

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(`Worker: ${codeOf(error)}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(`Job ${job?.name ?? 'unknown'} failed: ${codeOf(error)}`);
  }

  /** Runs this job once a minute, for all workers together. */
  protected async repeatEveryMinute(queue: Queue, name: string): Promise<void> {
    // Without a listener, BullMQ prints errors itself.
    queue.on('error', (error) => this.logger.error(`Queue: ${codeOf(error)}`));
    // The ID is always the same, so a restart changes the schedule and adds no second one.
    await queue.upsertJobScheduler(name, { every: EVERY_MINUTE }, { name });
  }
}
