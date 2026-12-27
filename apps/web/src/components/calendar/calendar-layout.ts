export const PIXELS_PER_MINUTE = 2;

/** Times are minutes after midnight on the business's wall clock. */
export interface TimeSpan {
  start: number;
  end: number;
}

export interface CalendarEntry extends TimeSpan {
  id: string;
  isCancelled: boolean;
  bufferBeforeMinutes?: number;
  bufferMinutes?: number;
}

/** Position inside a column that starts at `dayStart`. */
export function place({ start, end }: TimeSpan, dayStart: number) {
  return {
    top: (start - dayStart) * PIXELS_PER_MINUTE,
    height: (end - start) * PIXELS_PER_MINUTE,
  };
}

/** The full hours between two times, for the lines and labels. */
export function hoursBetween(dayStart: number, dayEnd: number): number[] {
  const first = Math.ceil(dayStart / 60) * 60;
  return Array.from({ length: Math.floor((dayEnd - first) / 60) + 1 }, (_, i) => first + i * 60);
}

const overlaps = (a: TimeSpan, b: TimeSpan) => a.start < b.end && b.start < a.end;

/**
 * A cancelled appointment stays readable while its time is free. As soon as a
 * new appointment, its buffer or time off needs that time, it shrinks to a
 * narrow strip and the other one gets the rest of the width. Cancelled ones that
 * overlap each other are shown as one.
 */
export function arrangeColumn<T extends CalendarEntry>(entries: T[], timeOff: TimeSpan[] = []) {
  const groups: (TimeSpan & { entries: T[] })[] = [];
  for (const entry of entries.filter((e) => e.isCancelled).sort((a, b) => a.start - b.start)) {
    const last = groups.at(-1);
    if (last && overlaps(last, entry)) {
      last.end = Math.max(last.end, entry.end);
      last.entries.push(entry);
    } else {
      groups.push({ start: entry.start, end: entry.end, entries: [entry] });
    }
  }
  const active = entries
    .filter((entry) => !entry.isCancelled)
    .map((entry) => ({
      entry,
      taken: {
        start: entry.start - (entry.bufferBeforeMinutes ?? 0),
        end: entry.end + (entry.bufferMinutes ?? 0),
      },
    }));
  const busy = [...active.map(({ taken }) => taken), ...timeOff];
  return {
    blocks: active.map(({ entry, taken }) => ({
      entry,
      isNarrow: groups.some((group) => overlaps(group, taken)),
    })),
    cancelled: groups.map((group) => ({
      ...group,
      isNarrow: busy.some((span) => overlaps(group, span)),
    })),
  };
}
