import type { Database } from '@bookly/db';
import {
  bookManually,
  cancelManually,
  findManualTimes,
  listBookingChoices,
  markNoShow,
  moveManually,
  searchCustomers,
  undoNoShow,
  type Actor,
} from '@bookly/domain';
import type {
  AvailabilityResponse,
  BookingChoicesResponse,
  CustomerSearchResponse,
  ManualBookingInput,
  ManualBookingResponse,
  ManualMoveInput,
  ManualTimesQuery,
} from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DATABASE } from '../database/database.constants.js';
import type { Env } from '../env.js';

@Injectable()
export class AppointmentsService {
  private readonly linkSecret: string;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    config: ConfigService<Env, true>,
  ) {
    this.linkSecret = config.get('BOOKING_LINK_SECRET', { infer: true });
  }

  listChoices(actor: Actor): Promise<BookingChoicesResponse> {
    return listBookingChoices(this.db, actor);
  }

  findTimes(actor: Actor, query: ManualTimesQuery): Promise<AvailabilityResponse> {
    return findManualTimes(this.db, this.atThisMoment(actor), query);
  }

  async book(actor: Actor, input: ManualBookingInput): Promise<ManualBookingResponse> {
    const context = { ...this.atThisMoment(actor), linkSecret: this.linkSecret };
    const { id } = await bookManually(this.db, context, input);
    return { id };
  }

  async move(actor: Actor, id: string, input: ManualMoveInput): Promise<void> {
    await moveManually(this.db, this.atThisMoment(actor), id, input);
  }

  cancel(actor: Actor, id: string): Promise<void> {
    return cancelManually(this.db, this.atThisMoment(actor), id);
  }

  markNoShow(actor: Actor, id: string): Promise<void> {
    return markNoShow(this.db, this.atThisMoment(actor), id);
  }

  undoNoShow(actor: Actor, id: string): Promise<void> {
    return undoNoShow(this.db, this.atThisMoment(actor), id);
  }

  async search(actor: Actor, query: string): Promise<CustomerSearchResponse> {
    return { customers: await searchCustomers(this.db, actor, query) };
  }

  private atThisMoment(actor: Actor) {
    return { ...actor, now: new Date() };
  }
}
