import {
  addDays,
  countDays,
  dateIn,
  END_OF_DAY,
  weekdayOf,
  type OverrideResponse,
  type Policies,
  type TimeOffResponse,
  type WeeklyShift,
} from '@bookly/shared';
import { clockOf, MINUTE } from './local-time.js';
import { merge, subtract, type Range } from './ranges.js';

export interface ServiceLength {
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
}

export interface SlotQuery {
  /** Of the business. All dates and minutes below are on its clock. */
  timeZone: string;
  /** The first and the last date to look at. */
  from: string;
  to: string;
  hours: WeeklyShift[];
  /** Each replaces the weekly hours of its date. */
  overrides: OverrideResponse[];
  /** Of this person and the business. Only what is approved: the status is not checked here. */
  timeOff: Pick<TimeOffResponse, 'startsOn' | 'endsOn' | 'startMin' | 'endMin'>[];
  /** Confirmed appointments and holds that have not run out, with their buffers. */
  busy: { from: Date; to: Date }[];
  service: ServiceLength;
  policies: Pick<Policies, 'slotIntervalMin' | 'minNoticeMin' | 'maxDaysAhead'>;
  now: Date;
}

/** What the customer sees, without buffers. */
export interface Slot {
  startsAt: Date;
  endsAt: Date;
}

/** The times of an appointment, as the database stores them: also with the buffers. */
export function timesOf(startsAt: Date, service: ServiceLength) {
  const start = startsAt.getTime();
  const end = start + service.durationMin * MINUTE;
  return {
    startsAt: new Date(start),
    endsAt: new Date(end),
    blockedFrom: new Date(start - service.bufferBeforeMin * MINUTE),
    blockedTo: new Date(end + service.bufferAfterMin * MINUTE),
  };
}

/**
 * When customers can book one person, in order. Only a suggestion: the database
 * decides who gets a slot.
 */
export function findSlots(query: SlotQuery): Slot[] {
  const { timeZone, service, policies } = query;
  const dates = bookableDates(query);
  const free = freeRanges(query, dates);

  const earliest = query.now.getTime() + policies.minNoticeMin * MINUTE;

  const slots: Slot[] = [];
  // Start times and free ranges are both in order, so this only moves forward.
  let index = 0;
  for (const date of dates) {
    const clock = clockOf(timeZone, date);
    for (let minute = 0; minute < END_OF_DAY; minute += policies.slotIntervalMin) {
      const { at, exists } = clock(minute);
      if (!exists || at < earliest) continue;
      const { startsAt, endsAt, blockedFrom, blockedTo } = timesOf(new Date(at), service);
      while ((free[index]?.to ?? Infinity) < blockedTo.getTime()) index += 1;
      const range = free[index];
      if (!range) return slots;
      if (range.from > blockedFrom.getTime()) continue;
      slots.push({ startsAt, endsAt });
    }
  }
  return slots;
}

function bookableDates({ timeZone, from, to, policies, now }: SlotQuery): string[] {
  const today = dateIn(timeZone, now);
  const lastDay = addDays(today, policies.maxDaysAhead);
  // Dates as text sort like dates.
  return datesBetween(from > today ? from : today, to < lastDay ? to : lastDay);
}

/** Working hours without everything that takes time away from them. */
function freeRanges(query: SlotQuery, dates: string[]): Range[] {
  const [first, last] = [dates[0], dates.at(-1)];
  if (first === undefined || last === undefined) return [];
  // With a day on each side, for appointments and buffers that go past midnight.
  const [start, end] = [addDays(first, -1), addDays(last, 1)];

  const overrides = new Map(query.overrides.map(({ date, shifts }) => [date, shifts]));
  const working = datesBetween(start, end).flatMap((date) => {
    const weekday = weekdayOf(date);
    const shifts = overrides.get(date) ?? query.hours.filter((shift) => shift.weekday === weekday);
    return shifts.map(({ startMin, endMin }) =>
      localRange(query.timeZone, [date, startMin], [date, endMin]),
    );
  });
  const timeOff = query.timeOff
    .filter(({ startsOn, endsOn }) => startsOn <= end && endsOn >= start)
    .map(({ startsOn, endsOn, startMin, endMin }) =>
      localRange(query.timeZone, [startsOn, startMin ?? 0], [endsOn, endMin ?? END_OF_DAY]),
    );
  const busy = query.busy.map(({ from, to }) => ({ from: from.getTime(), to: to.getTime() }));
  return subtract(merge(working), [...timeOff, ...busy]);
}

type LocalTime = [date: string, minute: number];

const localRange = (timeZone: string, from: LocalTime, to: LocalTime): Range => ({
  from: clockOf(timeZone, from[0])(from[1]).at,
  to: clockOf(timeZone, to[0])(to[1]).at,
});

const datesBetween = (first: string, last: string): string[] =>
  Array.from({ length: Math.max(0, countDays(first, last)) }, (_, day) => addDays(first, day));
