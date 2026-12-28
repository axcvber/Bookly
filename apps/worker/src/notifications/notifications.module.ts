import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../env.js';
import { createMailer, MAILER } from './mailer.js';
import { NotificationsQueue } from './notifications.queue.js';
import { NotificationsService } from './notifications.service.js';

@Module({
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
    NotificationsQueue,
  ],
})
export class NotificationsModule {}
