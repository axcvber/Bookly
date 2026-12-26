import type { Database } from '@bookly/db';
import { DomainError, settleAppointment } from '@bookly/domain';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

const MAX_PER_RUN = 500;

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Expires holds that ran out and completes appointments that ended. One that
   * fails does not stop the others and is due again next time.
   */
  async settleDue(now: Date): Promise<void> {
    const due = await this.db.findDueAppointments(now, MAX_PER_RUN);
    for (const { appointmentId, tenantId } of due) {
      try {
        await settleAppointment(this.db, { tenantId, now }, appointmentId);
      } catch (error) {
        this.logger.error(`Could not settle the appointment ${appointmentId}: ${codeOf(error)}`);
      }
    }
  }
}

/** Never the message: a database error can quote customer data. */
export function codeOf(error: unknown): string {
  if (error instanceof DomainError) return error.code;
  if (!(error instanceof Error)) return 'unknown error';
  return 'code' in error && typeof error.code === 'string'
    ? `${error.name} ${error.code}`
    : error.name;
}
