import { addDays } from '@bookly/shared';

export const MINUTE = 60_000;

/** A moment in epoch milliseconds, and whether the clock shows the wanted time then. */
export interface LocalMoment {
  at: number;
  exists: boolean;
}

/**
 * Finds the moments of one date, by minutes after midnight up to 1440. When the
 * clock shows a time twice, it is the first one. When the clock skips a time, it is
 * the moment of the change.
 */
export function clockOf(timeZone: string, date: string): (minute: number) => LocalMoment {
  const midnight = Date.parse(date);
  const [before, after] = offsetsAround(timeZone, midnight, Date.parse(addDays(date, 1)));
  // Without a change that day, there is nothing to look up for each minute.
  if (before === after) {
    return (minute) => ({ at: midnight + minute * MINUTE - before, exists: true });
  }
  return (minute) => resolve(timeZone, midnight + minute * MINUTE);
}

/** The moment of a time on the clock, or null when the clock skips it. */
export function momentOf(timeZone: string, date: string, minute: number): Date | null {
  const { at, exists } = clockOf(timeZone, date)(minute);
  return exists ? new Date(at) : null;
}

/** `wall` is what the clock shows, written as if it were UTC. */
function resolve(timeZone: string, wall: number): LocalMoment {
  const [before, after] = offsetsAround(timeZone, wall, wall);
  // The offset from before the change comes first, so it finds the first occurrence.
  for (const offset of [before, after]) {
    const at = wall - offset;
    if (offsetAt(timeZone, at) === offset) return { at, exists: true };
  }
  // Skipped: the change is after the first of these and not after the second.
  let low = wall - after;
  let high = wall - before;
  while (high - low > MINUTE) {
    const middle = low + Math.floor((high - low) / MINUTE / 2) * MINUTE;
    if (offsetAt(timeZone, middle) === before) low = middle;
    else high = middle;
  }
  return { at: high, exists: false };
}

const HOUR = 60 * MINUTE;

/**
 * Offsets go from -12 to +14 hours, so the real moments lie between these two, and
 * a change of the clock that matters does too.
 */
function offsetsAround(timeZone: string, first: number, last: number): [number, number] {
  return [offsetAt(timeZone, first - 14 * HOUR), offsetAt(timeZone, last + 12 * HOUR)];
}

/** How far the clock is ahead of UTC, in milliseconds. */
function offsetAt(timeZone: string, moment: number): number {
  const parts = formatterOf(timeZone).formatToParts(moment);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const wall = Date.UTC(
    ...([part('year'), part('month') - 1, part('day')] as const),
    ...([part('hour'), part('minute'), part('second')] as const),
  );
  return wall - Math.floor(moment / 1000) * 1000;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Creating one is slow, using it is not. */
function formatterOf(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en', {
      ...{ timeZone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23' },
      ...{ year: 'numeric', month: '2-digit', day: '2-digit' },
      ...{ hour: '2-digit', minute: '2-digit', second: '2-digit' },
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}
