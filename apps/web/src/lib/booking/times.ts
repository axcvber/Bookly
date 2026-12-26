import { addDays, dateIn, weekdayOf } from '@bookly/shared';

/** The Monday of the week of a date. */
export const mondayOf = (date: string) => addDays(date, 1 - weekdayOf(date));

/** Start times in UTC by their date where the business is, in order. */
export function groupByDate(times: string[], timeZone: string): Map<string, string[]> {
  const days = new Map<string, string[]>();
  for (const time of times) {
    const date = dateIn(timeZone, new Date(time));
    days.set(date, [...(days.get(date) ?? []), time]);
  }
  return days;
}

const parts = [
  { name: 'Morning', until: 12 },
  { name: 'Afternoon', until: 17 },
  { name: 'Evening', until: 24 },
];

/** Groups the times of one day. Parts without any are left out. */
export function partsOfDay(times: string[], timeZone: string) {
  const format = new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone });
  const hourOf = (time: string) =>
    Number(format.formatToParts(new Date(time)).find(({ type }) => type === 'hour')?.value);
  const partOf = (time: string) => parts.find(({ until }) => hourOf(time) < until)?.name;
  return parts
    .map(({ name }) => ({ name, times: times.filter((time) => partOf(time) === name) }))
    .filter((part) => part.times.length > 0);
}

/** The free times closest to one that was taken, in order. */
export function nearestTimes(times: string[], wanted: string, count = 3): string[] {
  const distance = (time: string) => Math.abs(Date.parse(time) - Date.parse(wanted));
  return times
    .filter((time) => time !== wanted)
    .toSorted((a, b) => distance(a) - distance(b))
    .slice(0, count)
    .toSorted();
}
