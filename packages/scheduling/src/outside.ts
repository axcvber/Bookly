import { addDays, dateIn } from '@bookly/shared';
import { datesBetween, workingTime, type WorkingTime } from './working-time.js';

export interface OutsideQuery<T> extends WorkingTime {
  appointments: T[];
}

/**
 * Appointments of one person that do not fit completely into the working time, with
 * their buffers. The same rule as for free times, so none that was just offered is here.
 */
export function findOutside<T extends { blockedFrom: Date; blockedTo: Date }>({
  appointments,
  ...query
}: OutsideQuery<T>): T[] {
  const dayOf = (moment: Date) => dateIn(query.timeZone, moment);
  // Only the days that matter, because an appointment can be far away. With a day on
  // each side, for working time that goes past midnight.
  const dates = new Set(
    appointments.flatMap(({ blockedFrom, blockedTo }) =>
      datesBetween(addDays(dayOf(blockedFrom), -1), addDays(dayOf(blockedTo), 1)),
    ),
  );
  const working = workingTime(query, [...dates].toSorted());
  return appointments.filter(
    ({ blockedFrom, blockedTo }) =>
      !working.some(({ from, to }) => from <= blockedFrom.getTime() && to >= blockedTo.getTime()),
  );
}
