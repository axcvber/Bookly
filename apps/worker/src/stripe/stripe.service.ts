import type { ClaimedStripeEvent, Database } from '@bookly/db';
import { claimStripeEvent, finishStripeEvent, type StripeEventOutcome } from '@bookly/domain';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../code-of.js';
import { DATABASE } from '../database/database.constants.js';
import { STRIPE_HANDLERS, type StripeHandlers } from './handlers.js';

const MAX_PER_RUN = 100;

@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(STRIPE_HANDLERS) private readonly handlers: StripeHandlers,
  ) {}

  /** What is left: a new attempt, or an event without a job. One that fails does not stop the others. */
  async processDue(getNow: () => Date): Promise<void> {
    for (const id of await this.db.findDueStripeEvents(getNow(), MAX_PER_RUN)) {
      try {
        await this.process(id, getNow);
      } catch (error) {
        // Due again when the claim ends.
        this.logger.error(`Could not process the event ${id}: ${codeOf(error)}`);
      }
    }
  }

  /** Safe to call for any event, at any time and by several workers. */
  async process(id: string, getNow: () => Date): Promise<void> {
    const event = await claimStripeEvent(this.db, id, getNow());
    if (!event) return;
    // Between two transactions, never inside one.
    const result = await this.handle(event);
    const status = await finishStripeEvent(this.db, event, result, getNow());
    const about = `The event ${id} (${event.type})`;
    if (result.outcome !== 'error') {
      this.logger.log(`${about} was ${result.outcome}`);
    } else if (status === 'failed') {
      this.logger.error(`${about} failed for good: ${result.code}`);
    } else {
      this.logger.warn(`${about} failed and is tried again: ${result.code}`);
    }
  }

  private async handle(event: ClaimedStripeEvent): Promise<StripeEventOutcome> {
    const handler = this.handlers[event.source].get(event.type);
    if (!handler) return { outcome: 'ignored' };
    try {
      await handler(event);
      return { outcome: 'processed' };
    } catch (error) {
      return { outcome: 'error', code: codeOf(error) };
    }
  }
}
