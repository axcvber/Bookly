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
