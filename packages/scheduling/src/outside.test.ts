import { weekdays } from '@bookly/shared';
import { expect, it } from 'vitest';
import { findOutside, type OutsideQuery } from './outside.js';

const appointment = (from: string, to: string) => ({
  ...{ blockedFrom: new Date(`${from}:00Z`), blockedTo: new Date(`${to}:00Z`) },
});
type Appointment = ReturnType<typeof appointment>;
const hours = (startMin: number, endMin: number) =>
  weekdays.map((weekday) => ({ weekday, startMin, endMin }));

const query = (changes: Partial<OutsideQuery<Appointment>> = {}) => ({
  ...{ timeZone: 'UTC', hours: hours(540, 720), overrides: [], timeOff: [], appointments: [] },
  ...changes,
});
const isOutside = (item: Appointment, changes: Partial<OutsideQuery<Appointment>> = {}) =>
  findOutside(query({ ...changes, appointments: [item] })).length === 1;

it('accepts what fits exactly, and nothing that starts earlier or ends later', () => {
  expect(isOutside(appointment('2027-01-04T09:00', '2027-01-04T12:00'))).toBe(false);
  expect(isOutside(appointment('2027-01-04T08:59', '2027-01-04T10:00'))).toBe(true);
  expect(isOutside(appointment('2027-01-04T11:00', '2027-01-04T12:01'))).toBe(true);
  expect(isOutside(appointment('2027-01-04T20:00', '2027-01-04T21:00'))).toBe(true);
});

it('looks at overrides, breaks and time off', () => {
  const morning = appointment('2027-01-04T09:00', '2027-01-04T10:00');
  const date = '2027-01-04';
  expect(isOutside(morning, { overrides: [{ date, shifts: [] }] })).toBe(true);
  expect(isOutside(morning, { overrides: [{ date: '2027-01-05', shifts: [] }] })).toBe(false);
  const off = (startMin: number, endMin: number) => ({
    timeOff: [{ startsOn: date, endsOn: date, startMin, endMin }],
  });
  expect(isOutside(morning, off(600, 660))).toBe(false);
  expect(isOutside(morning, off(570, 580))).toBe(true);
  const long = { startsOn: '2026-12-01', endsOn: '2027-02-01', startMin: null, endMin: null };
  expect(isOutside(morning, { timeOff: [long] })).toBe(true);
});

it('knows working time that goes past midnight', () => {
  const night = appointment('2027-01-04T23:30', '2027-01-05T00:30');
  expect(isOutside(night, { hours: hours(0, 1440) })).toBe(false);
  expect(isOutside(night, { hours: hours(600, 1440) })).toBe(true);
});

it('uses the clock of the business, also when it changes', () => {
  // 09:00 in Copenhagen is 08:00 in UTC until 27 March, and 07:00 from the 28th on.
  const timeZone = 'Europe/Copenhagen';
  expect(isOutside(appointment('2027-03-27T08:00', '2027-03-27T09:00'), { timeZone })).toBe(false);
  expect(isOutside(appointment('2027-03-28T07:00', '2027-03-28T08:00'), { timeZone })).toBe(false);
  expect(isOutside(appointment('2027-03-28T10:00', '2027-03-28T11:00'), { timeZone })).toBe(true);
});

it('returns only the ones outside, in the given order, also years apart', () => {
  const [late, fits, early] = [
    appointment('2031-05-05T20:00', '2031-05-05T21:00'),
    appointment('2029-05-05T10:00', '2029-05-05T11:00'),
    appointment('2027-01-04T07:00', '2027-01-04T08:00'),
  ];
  expect(findOutside(query({ appointments: [late, fits, early] }))).toEqual([late, early]);
});
