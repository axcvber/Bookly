import type { Database } from '@bookly/db';
import {
  addTimeOff,
  decideTimeOff,
  getSchedule,
  listHolidays,
  listTimeOffRequests,
  removeHoliday,
  removeOverride,
  removeTimeOff,
  saveHoliday,
  setOverride,
  setWeeklyHours,
  updateTimeOff,
  type Actor,
} from '@bookly/domain';
import type { SaveTimeOffInput, Shift, WeeklyShift } from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';

/** Which time off, and whose the address says it is. */
interface TimeOffRef {
  staffId: string;
  timeOffId: string;
}

@Injectable()
export class SchedulesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  get(actor: Actor, staffId: string) {
    return getSchedule(this.db, this.atThisMoment(actor), staffId);
  }

  setHours(actor: Actor, staffId: string, hours: WeeklyShift[]) {
    return setWeeklyHours(this.db, actor, staffId, hours);
  }

  setOverride(actor: Actor, staffId: string, date: string, shifts: Shift[]) {
    return setOverride(this.db, this.atThisMoment(actor), staffId, { date, shifts });
  }

  removeOverride(actor: Actor, staffId: string, date: string) {
    return removeOverride(this.db, actor, staffId, date);
  }

  addTimeOff(actor: Actor, staffId: string, input: SaveTimeOffInput) {
    return addTimeOff(this.db, this.atThisMoment(actor), staffId, input);
  }

  updateTimeOff(actor: Actor, ref: TimeOffRef, input: SaveTimeOffInput) {
    return updateTimeOff(this.db, this.atThisMoment(actor), ref, input);
  }

  removeTimeOff(actor: Actor, ref: TimeOffRef) {
    return removeTimeOff(this.db, actor, ref);
  }

  listRequests(actor: Actor) {
    return listTimeOffRequests(this.db, this.atThisMoment(actor));
  }

  decide(actor: Actor, timeOffId: string, status: 'approved' | 'declined') {
    return decideTimeOff(this.db, actor, timeOffId, status);
  }

  listHolidays(actor: Actor) {
    return listHolidays(this.db, this.atThisMoment(actor));
  }

  saveHoliday(actor: Actor, id: string | null, input: SaveTimeOffInput) {
    return saveHoliday(this.db, this.atThisMoment(actor), id, input);
  }

  removeHoliday(actor: Actor, id: string) {
    return removeHoliday(this.db, actor, id);
  }

  private atThisMoment(actor: Actor) {
    return { ...actor, now: new Date() };
  }
}
