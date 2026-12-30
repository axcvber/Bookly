import { PROCESS_STRIPE_EVENT, STRIPE_EVENTS_QUEUE, stripeEventJobSchema } from '@bookly/shared';
import { InjectQueue, Processor } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { JobProcessor } from '../queues/job-processor.js';
import { StripeService } from './stripe.service.js';

const PROCESS_DUE = 'process-due';

/** The API adds a job for each event. Those without one are found every minute. */
@Processor(STRIPE_EVENTS_QUEUE)
export class StripeProcessor extends JobProcessor implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(STRIPE_EVENTS_QUEUE) private readonly queue: Queue,
    private readonly stripe: StripeService,
  ) {
    super();
  }

  /** After RedisService has checked that Redis is there. */
  async onApplicationBootstrap(): Promise<void> {
    await this.repeatEveryMinute(this.queue, PROCESS_DUE);
    this.logger.log('Looking for events of Stripe every minute');
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case PROCESS_STRIPE_EVENT:
        return this.stripe.process(stripeEventJobSchema.parse(job.data).eventId, () => new Date());
      case PROCESS_DUE:
        return this.stripe.processDue(() => new Date());
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  }
}
