import type { CustomerListResponse } from '@bookly/shared';
import { expect, it } from 'vitest';
import { toCustomerDetails, toCustomerPage } from './to-texts';

const clock = { timezone: 'Europe/Copenhagen', today: '2026-12-28' };
const customer = { id: 'a', name: 'Signe', phone: null, email: null, noShows: 0 };
const visitOf = (dates: Pick<CustomerListResponse['customers'][number], 'nextAt' | 'lastAt'>) =>
  toCustomerPage({ ...clock, hasMore: false, customers: [{ ...customer, ...dates }] }).customers[0]
    ?.visit;

it('says the next appointment first, on the clock of the business', () => {
  const [nextAt, lastAt] = ['2027-01-05T23:30:00Z', '2026-12-01T09:00:00Z'];
  expect(visitOf({ nextAt, lastAt })).toBe('Next: Wed 6 January 2027, 00:30');
  expect(visitOf({ nextAt: null, lastAt })).toBe('Last: Tue 1 December, 10:00');
  expect(visitOf({ nextAt: null, lastAt: null })).toBe('No appointment took place');
});

it('links each appointment to its day in the calendar', () => {
  const appointment = {
    status: 'confirmed' as const,
    ...{ id: 'b', service: 'Haircut', staff: 'Maren', staffId: 'maren' },
    ...{ startsAt: '2027-01-05T23:30:00Z', endsAt: '2027-01-06T00:15:00Z' },
    ...{ priceMinor: 8500, paidMinor: 0, currency: 'EUR' },
  };
  const { upcoming, past, since } = toCustomerDetails({
    ...{ ...clock, ...customer, notes: null, createdAt: '2026-12-27T23:30:00Z' },
    counts: { appointments: 2, cancelled: 0, noShows: 0 },
    ...{ upcoming: [appointment], past: [appointment], hasMorePast: false },
  });
  expect(since).toBe('28 December 2026');
  expect(upcoming).toEqual([
    {
      ...{ id: 'b', status: 'confirmed', when: 'Wed 6 January 2027, 00:30–01:15' },
      ...{ what: 'Haircut with Maren · €85', href: '/app/calendar?date=2027-01-06&staff=maren' },
    },
  ]);
  expect(past[0]?.status).toBe('completed');

  const whatOf = (paidMinor: number) =>
    toCustomerDetails({
      ...{ ...clock, ...customer, notes: null, createdAt: '2026-12-27T23:30:00Z' },
      counts: { appointments: 1, cancelled: 0, noShows: 0 },
      ...{ upcoming: [{ ...appointment, paidMinor }], past: [], hasMorePast: false },
    }).upcoming[0]?.what;
  expect(whatOf(2000)).toBe('Haircut with Maren · €85, €20 paid online');
  expect(whatOf(8500)).toBe('Haircut with Maren · €85, paid online');
});
