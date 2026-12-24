import type { Database } from '@bookly/db';
import { createBusiness, listBusinesses } from '@bookly/domain';
import type { BusinessResponse, CreateBusinessInput } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/current-user.js';
import { DATABASE } from '../database/database.constants.js';

@Injectable()
export class BusinessesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  create(user: AuthenticatedUser, input: CreateBusinessInput): Promise<BusinessResponse> {
    return createBusiness(this.db, user, input);
  }

  listFor(user: AuthenticatedUser): Promise<BusinessResponse[]> {
    return listBusinesses(this.db, user.id);
  }
}
