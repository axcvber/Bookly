import type { Database, NotificationRef } from '@bookly/db';
import { claimNotification, finishNotification, type SendResult } from '@bookly/domain';
import { writeEmail } from '@bookly/emails';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { codeOf } from '../code-of.js';
import { DATABASE } from '../database/database.constants.js';
import type { Env } from '../env.js';
import { MAILER, type Mailer } from './mailer.js';
import { toEmail, type LinkOptions } from './to-email.js';

const MAX_PER_RUN = 100;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly links: LinkOptions;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(MAILER) private readonly mailer: Mailer,
    config: ConfigService<Env, true>,
  ) {
    this.links = {
      webUrl: config.get('WEB_URL', { infer: true }),
      filesUrl: config.get('FILES_URL', { infer: true }),
      linkSecret: config.get('BOOKING_LINK_SECRET', { infer: true }),
    };
  }

  /**
   * Sends what is due, one after another, because Resend limits how many it takes in a
   * second. One that fails does not stop the others.
   */
  async sendDue(getNow: () => Date): Promise<void> {
    for (const ref of await this.db.findDueNotifications(getNow(), MAX_PER_RUN)) {
      try {
        const result = await this.send(ref, getNow);
        // The others would only fail as well.
        if (result?.outcome === 'quota') return;
      } catch (error) {
        // Due again when the claim ends.
        this.logger.error(`Could not process the email ${ref.notificationId}: ${codeOf(error)}`);
      }
    }
  }

  private async send(
    { notificationId, tenantId }: NotificationRef,
    getNow: () => Date,
  ): Promise<SendResult | undefined> {
    const claimed = await claimNotification(this.db, { tenantId, now: getNow() }, notificationId);
    if (!claimed) return undefined;
    const { to, business, content } = claimed;
    const isForCustomer = content.kind === 'appointment' && content.isForCustomer;
    // Between two transactions, never inside one.
    const result = await this.mailer({
      ...{ id: notificationId, to, fromName: business.name },
      replyTo: isForCustomer ? business.contactEmail : null,
      ...(await writeEmail(toEmail(claimed, this.links), getNow())),
    });
    if (result.outcome !== 'sent') {
      this.logger.warn(`The email ${notificationId} was not sent: ${result.code}`);
    }
    await finishNotification(this.db, { tenantId, now: getNow() }, claimed, result);
    return result;
  }
}
