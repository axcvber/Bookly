import { currencyDigits } from '@bookly/shared';

const LOCALE = 'en-GB';

/** Such as Tuesday 5 January 2027 */
export const day = (date: Date, timeZone: string) =>
  date.toLocaleDateString(LOCALE, { dateStyle: 'full', timeZone }).replace(',', '');

/** Such as 10:15 */
export const time = (date: Date, timeZone: string) =>
  date.toLocaleTimeString(LOCALE, { timeStyle: 'short', timeZone });

/** Such as €85 or €85.50 */
export function price(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  return (minor / 10 ** digits).toLocaleString(LOCALE, {
    ...{ style: 'currency', currency, trailingZeroDisplay: 'stripIfInteger' },
    ...{ minimumFractionDigits: digits, maximumFractionDigits: digits },
  });
}

const clock = (minutes: number) => time(new Date(minutes * 60_000), 'UTC');

/** Such as "Tuesday 5 January 2027" and "14:00–16:00", or two days. */
export function days({
  startsOn,
  endsOn,
  startMin,
  endMin,
}: {
  startsOn: string;
  endsOn: string;
  startMin: number | null;
  endMin: number | null;
}): string[] {
  const first = day(new Date(startsOn), 'UTC');
  if (startsOn !== endsOn) return [`${first} to ${day(new Date(endsOn), 'UTC')}`];
  if (startMin === null || endMin === null) return [first];
  return [first, `${clock(startMin)}–${clock(endMin)}`];
}

/** For subjects, which have one line. */
export const oneLine = (text: string) => text.replaceAll(/[\s\p{Cc}]+/gu, ' ').trim();
