import { expect, it } from 'vitest';
import { addDays, countDays, dateIn, minuteIn, weekdayOf } from './dates.js';

it.each([
  ['Pacific/Kiritimati', '2026-12-31T10:00:00Z', '2027-01-01'],
  ['Pacific/Pago_Pago', '2027-01-01T10:59:00Z', '2026-12-31'],
  ['Europe/Copenhagen', '2026-12-24T23:00:00Z', '2026-12-25'],
  ['UTC', '2026-03-05T00:00:00Z', '2026-03-05'],
])('knows the date in %s at %s', (timeZone, moment, date) => {
  expect(dateIn(timeZone, new Date(moment))).toBe(date);
});

it.each([
  ['UTC', '2026-12-28T00:00:00Z', 0],
  ['Europe/Copenhagen', '2026-12-28T08:30:00Z', 570],
  ['Asia/Kathmandu', '2026-12-28T18:14:00Z', 1439],
  // The clocks go back at 03:00, so 02:30 comes twice.
  ['Europe/Copenhagen', '2027-10-31T00:30:00Z', 150],
  ['Europe/Copenhagen', '2027-10-31T01:30:00Z', 150],
])('knows the time in %s at %s', (timeZone, moment, minute) => {
  expect(minuteIn(timeZone, new Date(moment))).toBe(minute);
});

it.each([
  ['2026-12-28', '2026-12-28', 1],
  ['2026-12-28', '2027-01-02', 6],
  // The clocks change in between.
  ['2027-03-27', '2027-03-29', 3],
  ['2028-02-28', '2028-03-01', 3],
])('counts the days from %s to %s', (first, last, days) => {
  expect(countDays(first, last)).toBe(days);
});

it.each([
  ['2026-12-28', 5, '2027-01-02'],
  ['2027-03-27', 2, '2027-03-29'],
  ['2026-12-28', 0, '2026-12-28'],
])('adds to %s %i days', (date, days, expected) => {
  expect(addDays(date, days)).toBe(expected);
});

it.each([
  ['2026-12-27', 7],
  ['2026-12-28', 1],
  ['2027-01-02', 6],
])('knows the weekday of %s', (date, weekday) => {
  expect(weekdayOf(date)).toBe(weekday);
});
