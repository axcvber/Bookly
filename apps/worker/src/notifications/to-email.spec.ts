import {
  hashToken,
  manageToken,
  type AppointmentContent,
  type ClaimedNotification,
} from '@bookly/domain';
import { toEmail } from './to-email.js';

const options = {
  ...{ webUrl: 'https://bookly.test', filesUrl: 'https://files.test' },
  linkSecret: 'a secret that only the tests know',
};
const business: ClaimedNotification['business'] = {
  ...{ name: 'Atelier Nord', slug: 'atelier-nord', timezone: 'Pacific/Auckland' },
  ...{ address: null, phone: null, contactEmail: null, accentColor: null },
  ...{ logoKey: 'tenant/logo.png', isPublished: true },
};
const appointment: AppointmentContent = {
  ...{ kind: 'appointment', type: 'confirmation', isForCustomer: true, version: 0 },
  ...{ appointmentId: 'the-id', service: 'Haircut', staff: 'Maren', customer: null },
  // Already the next day where the business is.
  ...{ startsAt: new Date('2027-01-05T21:00:00Z'), endsAt: new Date('2027-01-05T22:00:00Z') },
  ...{ priceMinor: 0, paidMinor: 0, currency: 'EUR' },
  policies: { freeCancellationMin: 0, customersCanReschedule: true, keepsLatePayment: true },
};
const linkOf = (content: ClaimedNotification['content'], changes: Partial<typeof business> = {}) =>
  toEmail({ business: { ...business, ...changes }, content }, options).content.link;

it('gives customers the link of their appointment, or the page to book again', () => {
  const token = manageToken(options.linkSecret, 'the-id');
  expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
  expect(linkOf(appointment)).toBe(`https://bookly.test/manage/${token}`);
  const cancelled = { ...appointment, type: 'cancelled' } as const;
  expect(linkOf(cancelled)).toBe('https://bookly.test/b/atelier-nord');
  expect(linkOf(cancelled, { isPublished: false })).toBeNull();
});

it('gives the team the day in the calendar, and never the link of the customer', () => {
  const content = { ...appointment, isForCustomer: false };
  expect(linkOf(content)).toBe('https://bookly.test/app/calendar?date=2027-01-06');
});

it('shows the logo from where the files are', () => {
  const { business: shown } = toEmail({ business, content: appointment }, options);
  expect(shown.logoUrl).toBe('https://files.test/tenant/logo.png');
});
