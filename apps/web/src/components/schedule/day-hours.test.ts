import { saveOverrideSchema } from '@bookly/shared';
import { describe, expect, it } from 'vitest';
import {
  findProblem,
  suggestBreak,
  toDayHours,
  toShifts,
  windowOf,
  type DayHours,
} from './day-hours';

const day = (start: string, end: string, ...breaks: [string, string][]): DayHours => ({
  ...{ isOpen: true, start, end },
  breaks: breaks.map(([start, end]) => ({ start, end })),
});
const shift = (startMin: number, endMin: number) => ({ startMin, endMin });

describe('hours with breaks', () => {
  it.each([
    [[], { ...day('09:00', '17:00'), isOpen: false }],
    [[shift(540, 1080)], day('09:00', '18:00')],
    [[shift(540, 750), shift(795, 1080)], day('09:00', '18:00', ['12:30', '13:15'])],
    [
      [shift(0, 60), shift(90, 600), shift(601, 1440)],
      day('00:00', '00:00', ['01:00', '01:30'], ['10:00', '10:01']),
    ],
  ])('go from stored times and back: %j', (shifts, hours) => {
    expect(toDayHours(shifts)).toEqual(hours);
    expect(findProblem(hours)).toBeNull();
    expect(toShifts(hours)).toEqual(shifts);
  });

  it('are stored in order, however they were entered', () => {
    const hours = day('09:00', '18:00', ['15:00', '15:15'], ['12:00', '13:00']);
    expect(toShifts(hours)).toEqual([shift(540, 720), shift(780, 900), shift(915, 1080)]);
  });
});

describe('mistakes', () => {
  it.each([
    [day('', '18:00'), 'day', 'Enter when work starts and ends.'],
    [day('09:00', '09:00'), 'day', 'Set an end time after 09:00.'],
    [day('18:00', '09:00'), 'day', 'Work ends before it starts.'],
    [day('09:00', '18:00', ['13:30', '']), 0, 'Enter when the break starts and ends.'],
    [day('09:00', '18:00', ['13:30', '13:00']), 0, 'Set an end time after 13:30.'],
    [day('09:00', '18:00', ['09:00', '10:00']), 0, 'start after 09:00 and end before 18:00'],
    [day('09:00', '18:00', ['17:00', '18:00']), 0, 'start after 09:00 and end before 18:00'],
    [day('09:00', '18:00', ['17:00', '00:00']), 0, 'start after 09:00 and end before 18:00'],
    [day('09:00', '18:00', ['12:00', '13:00'], ['12:30', '14:00']), 1, 'Two breaks overlap.'],
    [day('09:00', '18:00', ['12:00', '13:00'], ['11:00', '12:00']), 1, 'Two breaks overlap.'],
  ])('are found in %j', (hours, at, message) => {
    const problem = findProblem(hours);
    expect(problem?.at).toBe(at);
    expect(problem?.message).toContain(message);
  });

  it('do not matter on a free day', () => {
    expect(findProblem({ ...day('', ''), isOpen: false })).toBeNull();
    expect(toShifts({ ...day('', ''), isOpen: false })).toEqual([]);
  });
});

it('finds every mistake that the API refuses', () => {
  const times = ['00:00', '09:00', '12:00', '13:00', '18:00'];
  for (const start of times)
    for (const end of times)
      for (const from of times)
        for (const to of times) {
          const hours = day(start, end, [from, to]);
          if (findProblem(hours)) continue;
          const shifts = toShifts(hours);
          expect(saveOverrideSchema.safeParse({ shifts }).success, JSON.stringify(hours)).toBe(
            true,
          );
        }
});

describe('a new break', () => {
  it.each([
    [day('09:00', '17:00'), { start: '12:30', end: '13:00' }],
    [day('09:00', '18:00', ['11:00', '12:00']), { start: '14:30', end: '15:00' }],
    [day('09:00', '10:00'), { start: '', end: '' }],
    [day('', '10:00'), { start: '', end: '' }],
  ])('fits into %j', (hours, suggestion) => {
    expect(suggestBreak(hours)).toEqual(suggestion);
    if (!suggestion.start) return;
    expect(findProblem({ ...hours, breaks: [...hours.breaks, suggestion] })).toBeNull();
  });
});

it('shows 08:00 to 20:00, or as much as needed', () => {
  expect(windowOf([])).toEqual(shift(480, 1200));
  expect(windowOf([shift(540, 1080)])).toEqual(shift(480, 1200));
  expect(windowOf([shift(390, 700), shift(720, 1350)])).toEqual(shift(360, 1380));
});
