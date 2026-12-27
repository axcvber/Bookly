import { expect, it } from 'vitest';
import { pathOf, rangeOf, readPlace } from './place';

const today = '2026-12-22';
const staffId = '0b2f7f3e-6d0c-4a53-9a43-0c3f9f0f5a11';

it.each([
  [{}, { view: 'day', date: today, staffId: null }],
  [
    { view: 'week', date: '2027-01-05', staff: staffId },
    { view: 'week', date: '2027-01-05', staffId },
  ],
  [
    { view: 'month', date: '2026-02-30', staff: 'x' },
    { view: 'day', date: today, staffId: null },
  ],
  [{ date: ['2027-01-05', '2027-01-06'] }, { view: 'day', date: today, staffId: null }],
  // Its week would go past the last date that the API knows.
  [{ date: '2099-12-30' }, { view: 'day', date: today, staffId: null }],
])('reads %j', (params, place) => {
  expect(readPlace(params, today)).toEqual(place);
});

it('makes an address that leads back to the same place, and leaves out today', () => {
  expect(pathOf({ view: 'day', date: today, staffId: null }, today)).toBe('/app/calendar');
  const place = { view: 'week', date: '2027-01-05', staffId } as const;
  const { searchParams } = new URL(pathOf(place, today), 'http://localhost');
  expect(readPlace(Object.fromEntries(searchParams), today)).toEqual(place);
});

it('shows a week from Monday to Sunday', () => {
  expect(rangeOf({ view: 'week', date: '2026-12-27' })).toEqual({
    ...{ from: '2026-12-21', to: '2026-12-27' },
  });
  expect(rangeOf({ view: 'day', date: today })).toEqual({ from: today, to: today });
});
