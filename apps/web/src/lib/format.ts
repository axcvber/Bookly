import { currencyDigits } from '@bookly/shared';

/** A price from minor units: 8500 EUR → €85, 8550 EUR → €85.50, 850 JPY → ¥850. */
export function formatMoney(minor: number, currency: string, locale: string): string {
  const digits = currencyDigits(currency);
  const format = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    trailingZeroDisplay: 'stripIfInteger',
  });
  return format.format(minor / 10 ** digits);
}

/** How long something takes: 45 min, 1 h, 1 h 30 min */
export function formatDuration(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours && `${hours} h`, (rest || !hours) && `${rest} min`].filter(Boolean).join(' ');
}

/** Minutes after midnight on the wall clock: 795 → 13:15, or 1:15 PM. */
export function formatMinutes(minutes: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(minutes * 60_000);
}

export function formatRange(start: number, end: number, locale: string): string {
  return `${formatMinutes(start, locale)}–${formatMinutes(end, locale)}`;
}

/** The day of a moment on the business's calendar: 30 December 2026 */
export function formatDate(iso: string, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(new Date(iso));
}

/** A date without a time, such as 2026-12-24 → Thu 24 December. The year only if it is another one. */
export function formatDay(date: string, today: string, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    ...({ weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' } as const),
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  });
  return format.format(new Date(date)).replace(',', '');
}

/** 28 – 30 December, or one day like formatDay. */
export function formatDays(first: string, last: string, today: string, locale: string): string {
  if (first === last) return formatDay(first, today, locale);
  const year = today.slice(0, 4);
  const format = new Intl.DateTimeFormat(locale, {
    ...{ day: 'numeric', month: 'long', timeZone: 'UTC' },
    ...((first.slice(0, 4) !== year || last.slice(0, 4) !== year) && { year: 'numeric' }),
  });
  // Without the narrow spaces that some versions put in.
  return format.formatRange(new Date(first), new Date(last)).replace(/\s/g, ' ');
}

/** The time of a moment on the business's clock: 13:15 */
export function formatTime(moment: Date, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    ...{ hour: '2-digit', minute: '2-digit', timeZone },
  }).format(moment);
}

/** 0 is free of charge. */
export const formatPrice = (minor: number, currency: string, locale: string): string =>
  minor === 0 ? 'Free' : formatMoney(minor, currency, locale);
