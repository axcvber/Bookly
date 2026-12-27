import type { Database } from '@bookly/db';
import { getCalendar, type Actor } from '@bookly/domain';
import type { CalendarQuery, CalendarResponse } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';
import { FilesService } from '../files/files.service.js';

@Injectable()
export class CalendarService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly files: FilesService,
  ) {}

  async get(actor: Actor, query: CalendarQuery): Promise<CalendarResponse> {
    const calendar = await getCalendar(this.db, { ...actor, now: new Date() }, query);
    return {
      ...calendar,
      staff: calendar.staff.map(({ photoKey, ...person }) => ({
        ...person,
        photoUrl: this.files.urlOf(photoKey),
      })),
    };
  }
}
