import { STRIPE_EVENTS_QUEUE } from '@bookly/shared';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QueuesModule } from '../queues/queues.module.js';
import { StripeController } from './stripe.controller.js';
import { StripeService } from './stripe.service.js';

@Module({
  imports: [QueuesModule, BullModule.registerQueue({ name: STRIPE_EVENTS_QUEUE })],
  controllers: [StripeController],
  providers: [StripeService],
})
export class StripeModule {}
