import { describe, expect, it } from 'vitest';
import { groupByDate, mondayOf, nearestTimes, partsOfDay } from './times';

it.each([
  ['2026-12-28', '2026-12-28'],
  ['2027-01-03', '2026-12-28'],
  ['2027-03-28', '2027-03-22'],
])('knows the Monday of %s', (date, monday) => {
  expect(mondayOf(date)).toBe(monday);
});

describe('groupByDate', () => {
  it.each([
    // The same moments are other days elsewhere.
    ['Europe/Copenhagen', ['2026-12-28', '2026-12-29']],
    ['Pacific/Auckland', ['2026-12-29']],
    ['America/Los_Angeles', ['2026-12-28']],
  ])('uses the day in %s', (timeZone, dates) => {
    const times = ['2026-12-28T12:00:00.000Z', '2026-12-28T23:30:00.000Z'];
    expect([...groupByDate(times, timeZone).keys()]).toEqual(dates);
  });

  it('is right on both sides of a change of the clocks', () => {
    // Midnight in Copenhagen is at 23:00 before, and at 22:00 after the change.
    const times = [
      '2027-03-27T23:00:00.000Z',
      '2027-03-28T21:59:00.000Z',
      '2027-03-28T22:00:00.000Z',
    ];
    expect([...groupByDate(times, 'Europe/Copenhagen')]).toEqual([
      ['2027-03-28', times.slice(0, 2)],
      ['2027-03-29', times.slice(2)],
    ]);
    const autumn = [
      '2027-10-30T22:00:00.000Z',
      '2027-10-31T22:59:00.000Z',
      '2027-10-31T23:00:00.000Z',
    ];
    expect([...groupByDate(autumn, 'Europe/Copenhagen').keys()]).toEqual([
      '2027-10-31',
      '2027-11-01',
    ]);
  });
});

it('puts times into parts of the day, on the clock of the business', () => {
  // 00:00, 11:45, 12:00, 16:45 and 17:00 in Copenhagen.
  const times = ['27T23:00', '28T10:45', '28T11:00', '28T15:45', '28T16:00'].map(
    (time) => `2026-12-${time}:00.000Z`,
  );
  const parts = partsOfDay(times, 'Europe/Copenhagen');
  expect(parts.map((part) => [part.name, part.times.length])).toEqual([
    ['Morning', 2],
    ['Afternoon', 2],
    ['Evening', 1],
  ]);
  expect(partsOfDay(times.slice(4), 'Europe/Copenhagen').map(({ name }) => name)).toEqual([
    'Evening',
  ]);
});

it('finds the closest free times before and after, in order', () => {
  const at = (time: string) => `2026-12-28T${time}:00.000Z`;
  const times = ['08:00', '09:45', '10:00', '10:30', '11:15', '15:00'].map(at);
  expect(nearestTimes(times, at('10:00'))).toEqual(['09:45', '10:30', '11:15'].map(at));
  expect(nearestTimes([at('08:00')], at('10:00'))).toEqual([at('08:00')]);
  expect(nearestTimes([], at('10:00'))).toEqual([]);
});
