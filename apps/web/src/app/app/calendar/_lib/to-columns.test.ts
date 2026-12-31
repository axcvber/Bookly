import type { CalendarResponse } from '@bookly/shared';
import { describe, expect, it } from 'vitest';
import { toColumns } from './to-columns';

const DAY = '2026-12-22';
const zone = 'Europe/Copenhagen';
type Appointment = CalendarResponse['appointments'][number];

const appointment = (startsAt: string, endsAt: string, more: Partial<Appointment> = {}) => ({
  ...{ id: 'a', staffId: 'maren', status: 'confirmed' as const, holdExpiresAt: null },
  ...{ startsAt, endsAt, blockedFrom: startsAt, blockedTo: endsAt },
  ...{ serviceId: 'haircut', service: 'Haircut', priceMinor: 8500, paidMinor: 0, currency: 'EUR' },
  customer: { name: 'Signe Hald', phone: '+45 1', hasEmail: true, email: 'signe@example.com' },
  ...more,
});
const calendar = (more: Partial<CalendarResponse> = {}): CalendarResponse => ({
  ...{ timezone: zone, today: DAY, appointments: [], timeOff: [] },
  staff: ['maren', 'soren'].map((id) => ({ id, name: id, photoUrl: null, active: true })),
  hours: { startMin: 540, endMin: 1050 },
  ...more,
});
const day = (more: Partial<CalendarResponse>, date = DAY) =>
  toColumns(calendar(more), { view: 'day', date, staffId: undefined });
const week = (more: Partial<CalendarResponse>, date = DAY) =>
  toColumns(calendar(more), { view: 'week', date, staffId: 'soren' });

it('has a column for each person, or for each day of one person in their colour', () => {
  expect(day({}).columns).toMatchObject([
    { id: 'maren', color: 'blue', isToday: true, person: {} },
    { id: 'soren', color: 'violet', isToday: true, person: {} },
  ]);
  const { columns } = week({});
  expect(columns.map(({ name }) => name)).toEqual([
    'Mon 21',
    'Tue 22',
    'Wed 23',
    'Thu 24',
    'Fri 25',
    'Sat 26',
    'Sun 27',
  ]);
  expect(columns.map(({ isToday }) => isToday).indexOf(true)).toBe(1);
  expect(new Set(columns.map(({ color }) => color))).toEqual(new Set(['violet']));
});

describe('an appointment', () => {
  it('is where the clock of the business says, with its buffers', () => {
    const item = appointment('2026-12-22T10:30:00Z', '2026-12-22T11:15:00Z', {
      ...{ blockedFrom: '2026-12-22T10:20:00Z', blockedTo: '2026-12-22T11:30:00Z' },
    });
    const { columns, details, firstStart } = day({ appointments: [item] });
    expect(columns[0]?.appointments).toMatchObject([
      { start: 690, end: 735, time: '11:30–12:15', bufferBeforeMinutes: 10, bufferMinutes: 15 },
    ]);
    expect(columns[1]?.appointments).toEqual([]);
    expect(firstStart).toBe(690);
    expect(details['a']).toEqual({
      ...{ id: 'a', status: 'confirmed', time: '11:30–12:15', day: 'Tue 22 December' },
      ...{ length: '10 min buffer + 45 min + 15 min buffer', service: 'Haircut', price: '€85' },
      paid: null,
      ...{ customer: 'Signe Hald', phone: '+45 1', email: 'signe@example.com', staff: 'maren' },
      ...{ staffId: 'maren', serviceId: 'haircut', startsAt: '2026-12-22T10:30:00Z' },
      ...{ hasEmail: true, customerId: null },
    });
  });

  it('that crosses midnight is on both days, cut at the edge', () => {
    const appointments = [
      appointment('2026-12-22T22:30:00Z', '2026-12-22T23:30:00Z', {
        ...{ staffId: 'soren', blockedFrom: '2026-12-22T22:15:00Z' },
        blockedTo: '2026-12-22T23:45:00Z',
      }),
    ];
    const { columns, dayStart, dayEnd } = week({ appointments });
    const time = '23:30–00:30';
    expect(columns[1]?.appointments).toMatchObject([{ start: 1410, end: 1440, time }]);
    expect(columns[1]?.appointments[0]).toHaveProperty('bufferBeforeMinutes', 15);
    expect(columns[1]?.appointments[0]).not.toHaveProperty('bufferMinutes');
    expect(columns[2]?.appointments).toMatchObject([{ start: 0, end: 30, bufferMinutes: 15 }]);
    expect(columns[2]?.appointments[0]).not.toHaveProperty('bufferBeforeMinutes');
    expect([dayStart, dayEnd]).toEqual([0, 1440]);
  });

  it('that ends at midnight is only on its own day', () => {
    const appointments = [
      appointment('2026-12-22T22:00:00Z', '2026-12-22T23:00:00Z', { staffId: 'soren' }),
    ];
    const { columns } = week({ appointments });
    expect(columns.map((column) => column.appointments.length)).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect(columns[1]?.appointments).toMatchObject([{ start: 1380, end: 1440 }]);
  });

  it('keeps its real length when the clocks go back, and never ends before it starts', () => {
    // 02:30 to 02:15 on the clock, which is 45 minutes.
    const back = appointment('2027-10-31T00:30:00Z', '2027-10-31T01:15:00Z');
    expect(day({ appointments: [back] }, '2027-10-31').columns[0]?.appointments).toMatchObject([
      { start: 150, end: 195, time: '02:30–02:15' },
    ]);
    // 01:30 to 03:30 on the clock, which is an hour.
    const forward = appointment('2027-03-28T00:30:00Z', '2027-03-28T01:30:00Z');
    expect(day({ appointments: [forward] }, '2027-03-28').columns[0]?.appointments).toMatchObject([
      { start: 90, end: 210, time: '01:30–03:30' },
    ]);
  });
});

it('shows full hours around the work and every appointment', () => {
  expect(day({})).toMatchObject({ dayStart: 540, dayEnd: 1080 });
  expect(day({ hours: null })).toMatchObject({ dayStart: 540, dayEnd: 1020 });
  const early = appointment('2026-12-22T06:10:00Z', '2026-12-22T07:00:00Z', {
    blockedFrom: '2026-12-22T05:55:00Z',
  });
  expect(day({ appointments: [early] })).toMatchObject({ dayStart: 360, dayEnd: 1080 });
});

it('cuts time off to the hours that are shown, and a holiday covers the rest', () => {
  const off = { startsOn: DAY, endsOn: DAY, staffId: 'maren' };
  const hours = (startMin: number, endMin: number) => ({ ...off, startMin, endMin });
  const timeOff = [hours(780, 1200), hours(300, 500)];
  expect(day({ timeOff }).columns.map((column) => column.timeOff)).toEqual([
    [{ start: 780, end: 1080, title: 'Time off', time: '13:00–20:00' }],
    [],
  ]);
  const holiday = { ...off, staffId: null, startMin: null, endMin: null };
  const all = { start: 540, end: 1080, title: 'Holiday', time: 'All day' };
  expect(day({ timeOff: [...timeOff, holiday] }).columns.map((c) => c.timeOff)).toEqual([
    [all],
    [all],
  ]);
});

it('knows when holds run out', () => {
  const holdExpiresAt = '2026-12-22T10:10:00.000Z';
  const held = appointment('2026-12-22T10:30:00Z', '2026-12-22T11:15:00Z', {
    ...{ status: 'held', holdExpiresAt },
  });
  expect(day({ appointments: [held] }).holds).toEqual({ a: Date.parse(holdExpiresAt) });
});
