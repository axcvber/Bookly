import { createPayments } from '@bookly/payments';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../env.js';
import { LimitsModule } from '../limits/limits.module.js';
import { PAYMENTS } from './payments.constants.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [LimitsModule],
  controllers: [PaymentsController],
  providers: [
    {
      provide: PAYMENTS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createPayments({ secretKey: config.get('STRIPE_SECRET_KEY', { infer: true }) }),
    },
    PaymentsService,
  ],
  exports: [PAYMENTS],
})
export class PaymentsModule {}
