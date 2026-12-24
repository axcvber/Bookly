import { expect, it } from 'vitest';
import { formatDate, formatMinutes, formatMoney, formatRange } from './format';

// Intl separates some parts with special spaces.
const plain = (text: string) => text.replace(/\s/g, ' ');

it.each([
  [8500, 'EUR', 'en-IE', '€85'],
  [8550, 'EUR', 'en-IE', '€85.50'],
  [8505, 'EUR', 'en-IE', '€85.05'],
  [0, 'EUR', 'en-IE', '€0'],
  [1234500, 'EUR', 'de-DE', '12.345 €'],
  [850, 'JPY', 'en-US', '¥850'],
  [12500, 'KWD', 'en-US', 'KWD 12.500'],
])('formats %i %s for %s', (minor, currency, locale, expected) => {
  expect(plain(formatMoney(minor, currency, locale))).toBe(expected);
});

it('writes times the way the locale does', () => {
  expect(formatMinutes(0, 'en-GB')).toBe('00:00');
  expect(formatRange(795, 840, 'en-GB')).toBe('13:15–14:00');
  expect(plain(formatMinutes(795, 'en-US'))).toBe('01:15 PM');
  expect(formatMinutes(1440, 'en-GB')).toBe('00:00');
});

it('shows the day in the time zone of the business', () => {
  const moment = '2026-12-30T23:30:00Z';
  expect(formatDate(moment, 'UTC', 'en-GB')).toBe('30 December 2026');
  expect(formatDate(moment, 'Europe/Copenhagen', 'en-GB')).toBe('31 December 2026');
  expect(formatDate(moment, 'America/New_York', 'en-US')).toBe('December 30, 2026');
});
