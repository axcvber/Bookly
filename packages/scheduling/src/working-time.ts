import {
  addDays,
  countDays,
  END_OF_DAY,
  weekdayOf,
  type OverrideResponse,
  type TimeOffResponse,
  type WeeklyShift,
} from '@bookly/shared';
import { clockOf } from './local-time.js';
import { merge, subtract, type Range } from './ranges.js';

/** Everything that decides when one person works. */
export interface WorkingTime {
  /** Of the business. All dates and minutes below are on its clock. */
  timeZone: string;
  hours: WeeklyShift[];
  /** Each replaces the weekly hours of its date. */
  overrides: OverrideResponse[];
  /** Of this person and the business. Only what is approved: the status is not checked here. */
  timeOff: Pick<TimeOffResponse, 'startsOn' | 'endsOn' | 'startMin' | 'endMin'>[];
}

/** When someone works on these dates, which are in order. */
export function workingTime(query: WorkingTime, dates: string[]): Range[] {
  const [first, last] = [dates[0], dates.at(-1)];
  if (first === undefined || last === undefined) return [];
  const overrides = new Map(query.overrides.map(({ date, shifts }) => [date, shifts]));
  const working = dates.flatMap((date) => {
    const weekday = weekdayOf(date);
    const shifts = overrides.get(date) ?? query.hours.filter((shift) => shift.weekday === weekday);
    return shifts.map(({ startMin, endMin }) =>
      localRange(query.timeZone, [date, startMin], [date, endMin]),
    );
  });
  const timeOff = query.timeOff
    .filter(({ startsOn, endsOn }) => startsOn <= last && endsOn >= first)
    .map(({ startsOn, endsOn, startMin, endMin }) =>
      localRange(query.timeZone, [startsOn, startMin ?? 0], [endsOn, endMin ?? END_OF_DAY]),
    );
  return subtract(merge(working), timeOff);
}

type LocalTime = [date: string, minute: number];

const localRange = (timeZone: string, from: LocalTime, to: LocalTime): Range => ({
  from: clockOf(timeZone, from[0])(from[1]).at,
  to: clockOf(timeZone, to[0])(to[1]).at,
});

export const datesBetween = (first: string, last: string): string[] =>
  Array.from({ length: Math.max(0, countDays(first, last)) }, (_, day) => addDays(first, day));
