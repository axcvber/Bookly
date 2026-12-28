import type { Database } from '@bookly/db';
import {
  eraseCustomer,
  exportCustomer,
  getCustomer,
  listCustomers,
  searchCustomers,
  setCustomerNotes,
  updateCustomer,
  type Actor,
} from '@bookly/domain';
import type {
  CustomerExport,
  CustomerListInput,
  CustomerListResponse,
  CustomerNotesInput,
  CustomerResponse,
  CustomerSearchResponse,
  UpdateCustomerInput,
} from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

@Injectable()
export class CustomersService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async search(actor: Actor, query: string): Promise<CustomerSearchResponse> {
    return { customers: await searchCustomers(this.db, actor, query) };
  }

  list(actor: Actor, input: CustomerListInput): Promise<CustomerListResponse> {
    return listCustomers(this.db, this.atThisMoment(actor), input);
  }

  get(actor: Actor, id: string): Promise<CustomerResponse> {
    return getCustomer(this.db, this.atThisMoment(actor), id);
  }

  update(actor: Actor, id: string, input: UpdateCustomerInput): Promise<void> {
    return updateCustomer(this.db, this.atThisMoment(actor), id, input);
  }

  setNotes(actor: Actor, id: string, { notes }: CustomerNotesInput): Promise<void> {
    return setCustomerNotes(this.db, this.atThisMoment(actor), id, notes);
  }

  export(actor: Actor, id: string): Promise<CustomerExport> {
    return exportCustomer(this.db, this.atThisMoment(actor), id);
  }

  erase(actor: Actor, id: string): Promise<void> {
    return eraseCustomer(this.db, this.atThisMoment(actor), id);
  }

  private atThisMoment(actor: Actor) {
    return { ...actor, now: new Date() };
  }
}
