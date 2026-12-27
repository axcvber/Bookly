// Dates of the calendar, as text such as 2026-12-28. They have no time and no
// time zone, so they are never a Date object that can shift by a day.

/** The date on the calendar of a time zone at this moment. */
export function dateIn(timeZone: string, moment: Date): string {
  const parts = new Intl.DateTimeFormat('en', {
    ...{ timeZone, calendar: 'gregory', numberingSystem: 'latn' },
    ...{ year: 'numeric', month: '2-digit', day: '2-digit' },
  }).formatToParts(moment);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** What the clock of a time zone shows at this moment, in minutes after midnight. */
export function minuteIn(timeZone: string, moment: Date): number {
  const parts = new Intl.DateTimeFormat('en', {
    ...{ timeZone, numberingSystem: 'latn', hourCycle: 'h23' },
    ...{ hour: '2-digit', minute: '2-digit' },
  }).formatToParts(moment);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return part('hour') * 60 + part('minute');
}

const DAY = 86_400_000;

/** The date this many days later. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

/** 1 is Monday, 7 is Sunday. */
export function weekdayOf(date: string): number {
  return new Date(date).getUTCDay() || 7;
}

/** How many days, with the first and the last one. */
export function countDays(first: string, last: string): number {
  // Both at midnight in UTC, where every day has 24 hours.
  return (Date.parse(last) - Date.parse(first)) / DAY + 1;
}
