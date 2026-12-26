import { addDays, dateIn, END_OF_DAY, type Policies } from '@bookly/shared';
import { clockOf, MINUTE } from './local-time.js';
import { subtract } from './ranges.js';
import { datesBetween, workingTime, type WorkingTime } from './working-time.js';

export interface ServiceLength {
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
}

export interface SlotQuery extends WorkingTime {
  /** The first and the last date to look at. */
  from: string;
  to: string;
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

/** Working time without what is taken. */
function freeRanges(query: SlotQuery, dates: string[]) {
  const [first, last] = [dates[0], dates.at(-1)];
  if (first === undefined || last === undefined) return [];
  // With a day on each side, for appointments and buffers that go past midnight.
  const around = datesBetween(addDays(first, -1), addDays(last, 1));
  const busy = query.busy.map(({ from, to }) => ({ from: from.getTime(), to: to.getTime() }));
  return subtract(workingTime(query, around), busy);
}
