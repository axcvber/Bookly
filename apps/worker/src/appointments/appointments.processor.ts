import { InjectQueue, Processor } from '@nestjs/bullmq';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { JobProcessor } from '../queues/job-processor.js';
import { AppointmentsService } from './appointments.service.js';

export const APPOINTMENTS_QUEUE = 'appointments';
const SETTLE = 'settle';

@Processor(APPOINTMENTS_QUEUE)
export class AppointmentsProcessor extends JobProcessor implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(APPOINTMENTS_QUEUE) private readonly queue: Queue,
    private readonly appointments: AppointmentsService,
  ) {
    super();
  }

  /** After RedisService has checked that Redis is there. */
  async onApplicationBootstrap(): Promise<void> {
    await this.repeatEveryMinute(this.queue, SETTLE);
    this.logger.log('Looking for due appointments every minute');
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case SETTLE:
        return this.appointments.settleDue(new Date());
      default:
        throw new Error(`Unknown job: ${job.name}`);
    }
  }
}
