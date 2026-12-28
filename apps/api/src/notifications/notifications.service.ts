import type { Database } from '@bookly/db';
import {
  dismissNotification,
  getReminders,
  listFailedNotifications,
  retryNotification,
  setReminders,
  type Actor,
} from '@bookly/domain';
import type { FailedNotificationsResponse, Reminders } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

@Injectable()
export class NotificationsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  getReminders(tenantId: string): Promise<Reminders> {
    return getReminders(this.db, tenantId);
  }

  setReminders(actor: Actor, input: Reminders): Promise<Reminders> {
    return setReminders(this.db, actor, input);
  }

  listFailed(tenantId: string): Promise<FailedNotificationsResponse> {
    return listFailedNotifications(this.db, { tenantId, now: new Date() });
  }

  retry(tenantId: string, id: string): Promise<void> {
    return retryNotification(this.db, { tenantId, now: new Date() }, id);
  }

  dismiss(tenantId: string, id: string): Promise<void> {
    return dismissNotification(this.db, { tenantId, now: new Date() }, id);
  }
}
