import type { Database, NotificationRef } from '@bookly/db';
import { claimNotification, finishNotification, type SendResult } from '@bookly/domain';
import { writeEmail } from '@bookly/emails';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../code-of.js';
import { DATABASE } from '../database/database.constants.js';
import { MAILER, type Mailer } from './mailer.js';

const MAX_PER_RUN = 100;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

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
    const { to, business, isForCustomer } = claimed;
    // Between two transactions, never inside one.
    const result = await this.mailer({
      ...{ id: notificationId, to, fromName: business.name },
      replyTo: isForCustomer ? business.contactEmail : null,
      ...writeEmail(claimed),
    });
    if (result.outcome !== 'sent') {
      this.logger.warn(`The email ${notificationId} was not sent: ${result.code}`);
    }
    await finishNotification(this.db, { tenantId, now: getNow() }, claimed, result);
    return result;
  }
}
