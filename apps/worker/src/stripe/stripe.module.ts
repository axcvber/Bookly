import type { Database } from '@bookly/db';
import { createPayments } from '@bookly/payments';
import { STRIPE_EVENTS_QUEUE } from '@bookly/shared';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../env.js';
import { DATABASE } from '../database/database.constants.js';
import { createHandlers, STRIPE_HANDLERS } from './handlers.js';
import { StripeProcessor } from './stripe.processor.js';
import { StripeService } from './stripe.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: STRIPE_EVENTS_QUEUE })],
  providers: [
    {
      provide: STRIPE_HANDLERS,
      inject: [DATABASE, ConfigService],
      useFactory: (db: Database, config: ConfigService<Env, true>) =>
        createHandlers(
          db,
          createPayments({ secretKey: config.get('STRIPE_SECRET_KEY', { infer: true }) }),
        ),
    },
    StripeService,
    StripeProcessor,
  ],
})
export class StripeModule {}
