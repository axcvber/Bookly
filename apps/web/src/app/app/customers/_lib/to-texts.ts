import {
  dateIn,
  type CustomerAppointment,
  type CustomerListResponse,
  type CustomerResponse,
} from '@bookly/shared';
import { formatDate, formatDay, formatPrice, formatTime } from '@/lib/format';
import { pathOf } from '@/lib/calendar/place';
import type { CustomerDetails, CustomerPage, HistoryItem } from './types';

const LOCALE = 'en-GB';

interface Clock {
  timezone: string;
  today: string;
}

const dayOf = (moment: string, { timezone, today }: Clock) =>
  formatDay(dateIn(timezone, new Date(moment)), today, LOCALE);
const timeOf = (moment: string, { timezone }: Clock) =>
  formatTime(new Date(moment), timezone, LOCALE);

export function toCustomerPage({
  customers,
  hasMore,
  ...clock
}: CustomerListResponse): CustomerPage {
  const at = (moment: string) => `${dayOf(moment, clock)}, ${timeOf(moment, clock)}`;
  return {
    hasMore,
    customers: customers.map(({ id, name, phone, email, nextAt, lastAt, noShows }) => ({
      ...{ id, name, noShows },
      contact: [phone, email].filter(Boolean).join(' · ') || 'No contact details',
      visit: nextAt
        ? `Next: ${at(nextAt)}`
        : lastAt
          ? `Last: ${at(lastAt)}`
          : 'No appointment took place',
    })),
  };
}

export function toCustomerDetails(customer: CustomerResponse): CustomerDetails {
  const { id, name, email, phone, notes, createdAt, counts, hasMorePast, timezone } = customer;
  return {
    ...{ id, name, email, phone, notes, counts, hasMorePast },
    since: formatDate(createdAt, timezone, LOCALE),
    upcoming: customer.upcoming.map((item) => toHistoryItem(item, customer)),
    past: customer.past.map((item) => ({
      ...toHistoryItem(item, customer),
      // The worker needs a moment until it says so, too.
      ...(item.status === 'confirmed' && { status: 'completed' as const }),
    })),
  };
}

function priceOf({ priceMinor, paidMinor, currency }: CustomerAppointment): string {
  const price = formatPrice(priceMinor, currency, LOCALE);
  if (paidMinor === 0) return price;
  const paid = formatPrice(paidMinor, currency, LOCALE);
  return paid === price ? `${price}, paid online` : `${price}, ${paid} paid online`;
}

function toHistoryItem(item: CustomerAppointment, clock: Clock): HistoryItem {
  const { id, status, startsAt, endsAt, service, staff, staffId } = item;
  const date = dateIn(clock.timezone, new Date(startsAt));
  return {
    ...{ id, status },
    when: `${dayOf(startsAt, clock)}, ${timeOf(startsAt, clock)}–${timeOf(endsAt, clock)}`,
    what: `${service} with ${staff} · ${priceOf(item)}`,
    href: pathOf({ view: 'day', date, staffId }, clock.today),
  };
}
