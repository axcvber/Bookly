import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../env.js';
import { createMailer, MAILER } from './mailer.js';
import { NOTIFICATIONS_QUEUE, NotificationsProcessor } from './notifications.processor.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE })],
  providers: [
    {
      provide: MAILER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createMailer({
          from: config.get('EMAIL_FROM', { infer: true }),
          resendKey: config.get('RESEND_API_KEY', { infer: true }),
          mailpitUrl: config.get('MAILPIT_URL', { infer: true }),
        }),
    },
    NotificationsService,
    NotificationsProcessor,
  ],
})
export class NotificationsModule {}
