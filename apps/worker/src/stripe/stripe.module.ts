import { STRIPE_EVENTS_QUEUE } from '@bookly/shared';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { handlers, STRIPE_HANDLERS } from './handlers.js';
import { StripeProcessor } from './stripe.processor.js';
import { StripeService } from './stripe.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: STRIPE_EVENTS_QUEUE })],
  providers: [{ provide: STRIPE_HANDLERS, useValue: handlers }, StripeService, StripeProcessor],
})
export class StripeModule {}
