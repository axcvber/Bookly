import type { OverrideResponse, Shift } from '@bookly/shared';

// Prisma has no type for a date without a time: it uses midnight in UTC.
export const toDay = (date: string) => new Date(`${date}T00:00:00Z`);
export const fromDay = (day: Date) => day.toISOString().slice(0, 10);

/** The rows come in order. A closed day has one row without times. */
export function groupByDate(
  rows: { date: Date; startMin: number | null; endMin: number | null }[],
): OverrideResponse[] {
  const days = new Map<string, Shift[]>();
  for (const { date, startMin, endMin } of rows) {
    const shifts = days.get(fromDay(date)) ?? [];
    if (startMin !== null && endMin !== null) shifts.push({ startMin, endMin });
    days.set(fromDay(date), shifts);
  }
  return [...days].map(([date, shifts]) => ({ date, shifts }));
}
