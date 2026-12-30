import { InjectQueue, Processor } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { JobProcessor } from '../queues/job-processor.js';
import { NotificationsService } from './notifications.service.js';

export const NOTIFICATIONS_QUEUE = 'notifications';
const SEND = 'send';

/** Which emails are due is in the database, so nothing is lost with Redis. */
@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends JobProcessor implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue,
    private readonly notifications: NotificationsService,
  ) {
    super();
  }

  /** After RedisService has checked that Redis is there. */
  async onApplicationBootstrap(): Promise<void> {
    await this.repeatEveryMinute(this.queue, SEND);
    this.logger.log('Looking for due emails every minute');
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case SEND:
        return this.notifications.sendDue(() => new Date());
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  }
}
