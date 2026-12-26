import type { Database } from '@bookly/db';
import { getPolicies, setPolicies, type Actor } from '@bookly/domain';
import type { Policies } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

@Injectable()
export class PoliciesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  get(tenantId: string): Promise<Policies> {
    return getPolicies(this.db, tenantId);
  }

  set(actor: Actor, input: Policies): Promise<Policies> {
    return setPolicies(this.db, actor, input);
  }
}
