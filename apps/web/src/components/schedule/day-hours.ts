import { areApart, END_OF_DAY, weekdays, type Shift, type WeeklyShift } from '@bookly/shared';

// A day the way people think of it: from, to and the breaks in between. It is
// stored as the times without a break.

/** Times as a field has them, such as 09:00. Empty while they are not complete. */
export interface TimeSpan {
  start: string;
  end: string;
}

export interface DayHours extends TimeSpan {
  isOpen: boolean;
  breaks: TimeSpan[];
}

export interface DayProblem {
  message: string;
  /** What to mark: the hours of the day, or the break with this index. */
  at: 'day' | number;
}

/** More than anyone needs, and within what the API takes. */
export const MAX_BREAKS = 5;

const pad = (value: number) => String(value).padStart(2, '0');

/** 540 → 09:00. The end of the day is 00:00. */
export const toTime = (minutes: number) =>
  `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;

/** 09:00 → 540. As an end, 00:00 means midnight at the end of the day. */
export function toMinutes(time: string, side: 'start' | 'end'): number | null {
  const match = /^(\d\d):(\d\d)/.exec(time);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return side === 'end' && minutes === 0 ? END_OF_DAY : minutes;
}

export function toDayHours(shifts: Shift[]): DayHours {
  const [first, last] = [shifts[0], shifts.at(-1)];
  // What someone gets who opens a free day.
  if (!first || !last) return { isOpen: false, start: '09:00', end: '17:00', breaks: [] };
  return {
    isOpen: true,
    start: toTime(first.startMin),
    end: toTime(last.endMin),
    breaks: shifts.slice(1).map(({ startMin }, index) => ({
      start: toTime(shifts[index]?.endMin ?? 0),
      end: toTime(startMin),
    })),
  };
}

const toRange = ({ start, end }: TimeSpan): Shift | null => {
  const [startMin, endMin] = [toMinutes(start, 'start'), toMinutes(end, 'end')];
  return startMin === null || endMin === null ? null : { startMin, endMin };
};

/** The first thing that is wrong, and how to fix it. */
export function findProblem(day: DayHours): DayProblem | null {
  if (!day.isOpen) return null;
  const hours = toRange(day);
  if (!hours) return { at: 'day', message: 'Enter when work starts and ends.' };
  if (hours.endMin <= hours.startMin) {
    return {
      at: 'day',
      message: `Work ends before it starts. Set an end time after ${day.start}.`,
    };
  }
  const earlier: Shift[] = [];
  for (const [at, item] of day.breaks.entries()) {
    const range = toRange(item);
    if (!range) return { at, message: 'Enter when the break starts and ends.' };
    if (range.endMin <= range.startMin) {
      return {
        at,
        message: `Break ends before it starts. Set an end time after ${item.start}.`,
      };
    }
    if (range.startMin <= hours.startMin || range.endMin >= hours.endMin) {
      return {
        at,
        message: `Breaks have to start after ${day.start} and end before ${day.end}.`,
      };
    }
    earlier.push(range);
    if (!areApart(earlier)) {
      return { at, message: 'Two breaks overlap. Leave some time between them.' };
    }
  }
  return null;
}

/** For a day without a problem. Empty means not working. */
export function toShifts(day: DayHours): Shift[] {
  const hours = day.isOpen && toRange(day);
  if (!hours) return [];
  const breaks = day.breaks
    .flatMap((item) => toRange(item) ?? [])
    .toSorted((a, b) => a.startMin - b.startMin);
  return [...breaks, null].map((next, index) => ({
    startMin: breaks[index - 1]?.endMin ?? hours.startMin,
    endMin: next?.startMin ?? hours.endMin,
  }));
}

/** Half an hour in the middle of the longest time without a break. */
export function suggestBreak(day: DayHours): TimeSpan {
  const shifts = findProblem(day) ? [] : toShifts(day);
  const [longest] = shifts.toSorted((a, b) => b.endMin - b.startMin - (a.endMin - a.startMin));
  if (!longest || longest.endMin - longest.startMin < 120) return { start: '', end: '' };
  const middle = (longest.startMin + longest.endMin) / 2;
  const start = Math.floor((middle - 15) / 30) * 30;
  return { start: toTime(start), end: toTime(start + 30) };
}

/** Minutes of work. */
export const totalOf = (shifts: Shift[]) =>
  shifts.reduce((sum, { startMin, endMin }) => sum + endMin - startMin, 0);

/** What the timelines show: 08:00 to 20:00, or more when someone works outside of that. */
export function windowOf(shifts: Shift[]): Shift {
  const starts = shifts.map(({ startMin }) => Math.floor(startMin / 60) * 60);
  const ends = shifts.map(({ endMin }) => Math.ceil(endMin / 60) * 60);
  return { startMin: Math.min(8 * 60, ...starts), endMin: Math.max(20 * 60, ...ends) };
}

/** Seven days, from Monday on. */
export const toWeek = (hours: WeeklyShift[]): DayHours[] =>
  weekdays.map((weekday) => toDayHours(hours.filter((shift) => shift.weekday === weekday)));

/** For a week without a problem. */
export const toWeeklyShifts = (week: DayHours[]): WeeklyShift[] =>
  weekdays.flatMap((weekday, index) =>
    toShifts(week[index] ?? toDayHours([])).map((shift) => ({ weekday, ...shift })),
  );
