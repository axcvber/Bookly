import type { Database } from '@bookly/db';
import { getSetup, setPublished, type Actor } from '@bookly/domain';
import type { SetupResponse } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

@Injectable()
export class PublishingService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  getSetup(tenantId: string): Promise<SetupResponse> {
    return getSetup(this.db, tenantId);
  }

  setPublished(actor: Actor, isPublished: boolean): Promise<SetupResponse> {
    return setPublished(this.db, { ...actor, now: new Date() }, isPublished);
  }
}
