import { weekdays, type Shift } from '@bookly/shared';
import { describe, expect, it } from 'vitest';
import { findSlots, type SlotQuery } from './slots.js';

const at = (hour: number, minute = 0) => hour * 60 + minute;
const shift = (startMin: number, endMin: number): Shift => ({ startMin, endMin });
const everyDay = (...shifts: Shift[]) =>
  weekdays.flatMap((weekday) => shifts.map((times) => ({ weekday, ...times })));
const day = (date: string) => ({ from: date, to: date });
const wholeDays = (startsOn: string, endsOn = startsOn) => ({
  ...{ startsOn, endsOn, startMin: null, endMin: null },
});

const MONDAY = '2027-01-04';

const query = (changes: Partial<SlotQuery> = {}): SlotQuery => ({
  timeZone: 'UTC',
  ...day(MONDAY),
  hours: everyDay(shift(at(9), at(12))),
  overrides: [],
  timeOff: [],
  busy: [],
  service: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 0 },
  policies: { slotIntervalMin: 60, minNoticeMin: 0, maxDaysAhead: 365 },
  now: new Date('2027-01-01T00:00:00Z'),
  ...changes,
});

/** Start times in UTC, such as 2027-01-04T09:00. */
const starts = (changes?: Partial<SlotQuery>) =>
  findSlots(query(changes)).map(({ startsAt }) => startsAt.toISOString().slice(0, 16));
/** Only the time, for tests within one day. */
const times = (changes?: Partial<SlotQuery>) => starts(changes).map((start) => start.slice(11));

const service = (durationMin: number, bufferBeforeMin = 0, bufferAfterMin = 0) => ({
  ...{ durationMin, bufferBeforeMin, bufferAfterMin },
});
const policies = (changes: Partial<SlotQuery['policies']>) => ({
  ...query().policies,
  ...changes,
});
const busy = (from: string, to: string) => ({
  from: new Date(`${MONDAY}T${from}:00Z`),
  to: new Date(`${MONDAY}T${to}:00Z`),
});

it('offers every start that ends within working hours', () => {
  expect(times()).toEqual(['09:00', '10:00', '11:00']);
  expect(findSlots(query())[0]).toEqual({
    startsAt: new Date('2027-01-04T09:00:00Z'),
    endsAt: new Date('2027-01-04T10:00:00Z'),
  });
});

it('uses the hours of the weekday, in the time zone of the business', () => {
  const hours = [{ weekday: 1, ...shift(at(9), at(11)) }];
  const week = { hours, from: '2027-01-03', to: '2027-01-10' };
  expect(starts({ ...week, timeZone: 'Asia/Kolkata' })).toEqual([
    '2027-01-04T03:30',
    '2027-01-04T04:30',
  ]);
});

it('counts start times from the full hour, not from the start of the shift', () => {
  const hours = everyDay(shift(at(9, 10), at(10)));
  expect(
    times({ hours, service: service(15), policies: policies({ slotIntervalMin: 15 }) }),
  ).toEqual(['09:15', '09:30', '09:45']);
});

it('leaves out breaks', () => {
  const hours = everyDay(shift(at(9), at(11)), shift(at(11, 30), at(13)));
  expect(times({ hours, policies: policies({ slotIntervalMin: 30 }) })).toEqual([
    ...['09:00', '09:30', '10:00', '11:30', '12:00'],
  ]);
});

describe('buffers', () => {
  const every15 = policies({ slotIntervalMin: 15 });

  it('fit within working hours', () => {
    const hours = everyDay(shift(at(9), at(10, 30)));
    expect(times({ hours, service: service(30, 15, 15), policies: every15 })).toEqual([
      ...['09:15', '09:30', '09:45'],
    ]);
  });

  it('fit before and after a break', () => {
    const hours = everyDay(shift(at(9), at(10)), shift(at(11), at(12)));
    expect(times({ hours, service: service(30, 15, 15), policies: every15 })).toEqual([
      ...['09:15', '11:15'],
    ]);
  });

  it('may touch an appointment but not overlap it', () => {
    const changes = { busy: [busy('10:00', '11:00')], policies: every15 };
    expect(times({ ...changes, service: service(45) })).toEqual([
      '09:00',
      '09:15',
      '11:00',
      '11:15',
    ]);
    expect(times({ ...changes, service: service(45, 0, 15) })).toEqual(['09:00', '11:00']);
    expect(times({ ...changes, service: service(45, 15, 0) })).toEqual(['09:15', '11:15']);
  });
});

describe('busy ranges', () => {
  it('leave out what overlaps, in any order', () => {
    expect(times({ busy: [busy('11:00', '12:00'), busy('09:00', '10:00')] })).toEqual(['10:00']);
    expect(times({ busy: [busy('09:59', '10:01')] })).toEqual(['11:00']);
    expect(times({ busy: [busy('08:00', '13:00'), busy('09:00', '09:30')] })).toEqual([]);
  });
});

describe('overrides', () => {
  it('replace the weekly hours', () => {
    const overrides = [{ date: MONDAY, shifts: [shift(at(14), at(15)), shift(at(16), at(17))] }];
    expect(times({ overrides })).toEqual(['14:00', '16:00']);
  });

  it('make a day free', () => {
    const overrides = [{ date: MONDAY, shifts: [] }];
    expect(starts({ overrides, to: '2027-01-05' })).toEqual([
      ...['2027-01-05T09:00', '2027-01-05T10:00', '2027-01-05T11:00'],
    ]);
  });

  it('open a day that is normally free', () => {
    const overrides = [{ date: MONDAY, shifts: [shift(at(9), at(10))] }];
    expect(times({ hours: [], overrides })).toEqual(['09:00']);
  });
});

describe('time off', () => {
  it('covers the first and the last day', () => {
    const timeOff = [wholeDays('2027-01-05', '2027-01-06')];
    const hours = everyDay(shift(at(9), at(10)));
    expect(starts({ hours, timeOff, to: '2027-01-07' })).toEqual([
      ...['2027-01-04T09:00', '2027-01-07T09:00'],
    ]);
  });

  it('covers some hours of a day', () => {
    const timeOff = [{ startsOn: MONDAY, endsOn: MONDAY, startMin: at(9, 30), endMin: at(11) }];
    expect(times({ timeOff })).toEqual(['11:00']);
  });

  it('counts when it started long ago', () => {
    expect(times({ timeOff: [wholeDays('2026-01-01', '2028-01-01')] })).toEqual([]);
  });

  it('also applies on dates with other hours', () => {
    const overrides = [{ date: MONDAY, shifts: [shift(at(14), at(15))] }];
    expect(times({ overrides, timeOff: [wholeDays(MONDAY)] })).toEqual([]);
  });
});

describe('policies', () => {
  it('offer a start exactly at the end of the notice', () => {
    const changes = { policies: policies({ minNoticeMin: 120 }) };
    expect(times({ ...changes, now: new Date('2027-01-04T08:00:00Z') })).toEqual([
      '10:00',
      '11:00',
    ]);
    expect(times({ ...changes, now: new Date('2027-01-04T08:00:00.001Z') })).toEqual(['11:00']);
  });

  it('never offer the past', () => {
    expect(starts({ from: '2026-12-01', now: new Date('2027-01-04T10:30:00Z') })).toEqual([
      '2027-01-04T11:00',
    ]);
  });

  it('count days ahead from today, where the business is', () => {
    const changes = {
      timeZone: 'Pacific/Auckland',
      hours: everyDay(shift(at(9), at(10))),
      ...{ from: '2027-01-01', to: '2027-02-01' },
      policies: policies({ maxDaysAhead: 7 }),
      // Already 5 January in Auckland, which is 13 hours ahead.
      now: new Date('2027-01-04T12:00:00Z'),
    };
    const found = starts(changes);
    expect(found).toHaveLength(8);
    expect(found[0]).toBe('2027-01-04T20:00');
    expect(found.at(-1)).toBe('2027-01-11T20:00');
  });

  it('offer nothing for dates outside of the limits', () => {
    expect(starts({ ...day('2026-12-31') })).toEqual([]);
    expect(starts({ ...day('2028-01-02') })).toEqual([]);
    expect(starts({ from: '2027-01-05', to: '2027-01-04' })).toEqual([]);
  });
});

describe('midnight', () => {
  it('ends the day', () => {
    expect(times({ hours: everyDay(shift(at(22), at(24))) })).toEqual(['22:00', '23:00']);
    expect(times({ hours: everyDay(shift(at(22), at(24))), service: service(90) })).toEqual([
      '22:00',
    ]);
  });

  it('does not interrupt someone who works through it', () => {
    const hours = everyDay(shift(0, at(1)), shift(at(23), at(24)));
    expect(starts({ hours, service: service(90) })).toEqual(['2027-01-04T23:00']);
    // The buffer reaches into the day before.
    expect(times({ hours, service: service(60, 30, 0) })).toEqual(['00:00']);
  });

  it('can be a break', () => {
    const hours = everyDay(shift(at(0, 5), at(1)), shift(at(23), at(24)));
    expect(starts({ hours, service: service(90) })).toEqual([]);
  });

  it('starts time off', () => {
    const hours = everyDay(shift(0, at(1)), shift(at(23), at(24)));
    const timeOff = [wholeDays('2027-01-05')];
    expect(starts({ hours, timeOff })).toEqual(['2027-01-04T00:00', '2027-01-04T23:00']);
    expect(starts({ hours, timeOff, service: service(90) })).toEqual([]);
  });
});

describe('daylight saving', () => {
  const nights = (timeZone: string, date: string, changes: Partial<SlotQuery> = {}) =>
    starts({ timeZone, ...day(date), hours: everyDay(shift(0, at(5))), ...changes });

  it('keeps the local time when the clocks change', () => {
    const changes = { timeZone: 'Europe/Copenhagen', hours: everyDay(shift(at(9), at(10))) };
    expect(starts({ ...changes, from: '2027-03-27', to: '2027-03-28' })).toEqual([
      ...['2027-03-27T08:00', '2027-03-28T07:00'],
    ]);
    expect(starts({ ...changes, from: '2027-10-30', to: '2027-10-31' })).toEqual([
      ...['2027-10-30T07:00', '2027-10-31T08:00'],
    ]);
  });

  it('skips times that do not exist, in Copenhagen', () => {
    // 01:00 is followed by 03:00.
    expect(nights('Europe/Copenhagen', '2027-03-28')).toEqual([
      ...['2027-03-27T23:00', '2027-03-28T00:00', '2027-03-28T01:00', '2027-03-28T02:00'],
    ]);
  });

  it('starts a shift when the clocks change if its start does not exist', () => {
    const hours = everyDay(shift(at(2, 30), at(4)));
    expect(nights('Europe/Copenhagen', '2027-03-28', { hours })).toEqual(['2027-03-28T01:00']);
    const skipped = everyDay(shift(at(2), at(3)));
    expect(nights('Europe/Copenhagen', '2027-03-28', { hours: skipped })).toEqual([]);
  });

  it('changes the clocks at the exact minute', () => {
    // The hour before the change fits exactly.
    const ends = everyDay(shift(at(1), at(2, 30)));
    expect(nights('Europe/Copenhagen', '2027-03-28', { hours: ends })).toEqual([
      '2027-03-28T00:00',
    ]);
    // A buffer of one minute no longer fits after it.
    const hours = everyDay(shift(at(2, 30), at(4)));
    const changes = { hours, service: service(30, 1, 0) };
    expect(nights('Europe/Copenhagen', '2027-03-28', changes)).toEqual([]);
  });

  it('offers times that occur twice once, in Copenhagen', () => {
    // 02:00 is at 00:00 and at 01:00 in UTC.
    expect(nights('Europe/Copenhagen', '2027-10-31')).toEqual([
      ...['2027-10-30T22:00', '2027-10-30T23:00', '2027-10-31T00:00'],
      ...['2027-10-31T02:00', '2027-10-31T03:00'],
    ]);
  });

  it('counts real minutes through both hours', () => {
    const hours = everyDay(shift(at(1), at(3)));
    const changes = { hours, service: service(180) };
    // From 01:00 to 03:00 are three hours that night.
    expect(nights('Europe/Copenhagen', '2027-10-31', changes)).toEqual(['2027-10-30T23:00']);
    expect(nights('Europe/Copenhagen', '2027-10-30', changes)).toEqual([]);
  });

  it('knows a day that starts at 01:00, in Santiago', () => {
    expect(nights('America/Santiago', '2027-09-05').slice(0, 2)).toEqual([
      ...['2027-09-05T04:00', '2027-09-05T05:00'],
    ]);
  });

  it('knows a day that has 23:00 twice, in Santiago', () => {
    const hours = everyDay(shift(at(22), at(24)));
    expect(nights('America/Santiago', '2027-04-03', { hours })).toEqual([
      ...['2027-04-04T01:00', '2027-04-04T02:00'],
    ]);
    // 22:00 to 24:00 are three hours that night.
    const changes = { hours, service: service(180) };
    expect(nights('America/Santiago', '2027-04-03', changes)).toEqual(['2027-04-04T01:00']);
  });

  it('knows a day that has midnight twice, in Havana', () => {
    expect(nights('America/Havana', '2027-11-07').slice(0, 2)).toEqual([
      ...['2027-11-07T04:00', '2027-11-07T06:00'],
    ]);
    // A day off starts at the first one.
    const timeOff = [wholeDays('2027-11-07')];
    expect(nights('America/Havana', '2027-11-07', { timeOff })).toEqual([]);
  });

  it('knows changes of half an hour, on Lord Howe Island', () => {
    const changes = { service: service(30), policies: policies({ slotIntervalMin: 30 }) };
    const hours = everyDay(shift(at(1, 30), at(3)));
    // 02:00 to 02:30 do not exist.
    expect(nights('Australia/Lord_Howe', '2027-10-03', { ...changes, hours })).toEqual([
      ...['2027-10-02T15:00', '2027-10-02T15:30'],
    ]);
    // 01:30 to 02:00 occur twice.
    expect(nights('Australia/Lord_Howe', '2027-04-04', { ...changes, hours })).toEqual([
      ...['2027-04-03T14:30', '2027-04-03T15:30', '2027-04-03T16:00'],
    ]);
  });
});
