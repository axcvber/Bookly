import type { AppointmentEmail, Business, EmailContent } from './types.js';

// For the tests and for `pnpm emails:preview`. Never used in production.

const business: Business = {
  ...{ name: 'Atelier Nord', timezone: 'Europe/Copenhagen', address: 'Bredgade 42, København' },
  ...{ phone: '+45 12 34 56 78', contactEmail: 'hello@nord.example' },
  ...{ accentColor: null, logoUrl: null },
};
const appointment: AppointmentEmail = {
  ...{ kind: 'appointment', type: 'confirmation', isForCustomer: true, version: 0 },
  appointmentId: '11111111-1111-4111-8111-111111111111',
  startsAt: new Date('2027-01-05T09:15:00Z'),
  endsAt: new Date('2027-01-05T10:00:00Z'),
  ...{ priceMinor: 8500, paidMinor: 0, currency: 'EUR', service: 'Architectural haircut' },
  staff: 'Maren Lindholm',
  policies: { freeCancellationMin: 1440, customersCanReschedule: true, keepsLatePayment: true },
  customer: null,
  link: 'https://bookly.example/manage/token',
};
const customer = { name: 'Freja Lund', phone: '+45 28 41 90 12', email: 'freja@example.com' };
const calendar = 'https://bookly.example/app/calendar?date=2027-01-05';
const staffPage = 'https://bookly.example/app/staff';
const days = { startsOn: '2027-01-12', endsOn: '2027-01-14', startMin: null, endMin: null };

const forCustomer = (type: AppointmentEmail['type'], changes: Partial<AppointmentEmail> = {}) => ({
  business,
  content: { ...appointment, type, ...changes },
});
const forTeam = (type: AppointmentEmail['type']) => ({
  business,
  content: { ...appointment, type, isForCustomer: false, customer, link: calendar },
});

export const examples: Record<string, EmailContent> = {
  confirmation: forCustomer('confirmation'),
  'confirmation with the look of a business': {
    business: { ...business, accentColor: '#ffd400', logoUrl: 'https://placehold.co/300x120.png' },
    content: appointment,
  },
  'confirmation with only what is needed': {
    business: { ...business, address: null, phone: null, contactEmail: null },
    content: {
      ...{ ...appointment, priceMinor: 0 },
      policies: { freeCancellationMin: 0, customersCanReschedule: false, keepsLatePayment: true },
    },
  },
  'confirmation with a deposit': forCustomer('confirmation', { paidMinor: 2000 }),
  'confirmation that is paid in full': forCustomer('confirmation', { paidMinor: 8500 }),
  reminder: forCustomer('reminder'),
  'new time': forCustomer('rescheduled', { version: 1 }),
  cancelled: forCustomer('cancelled', {
    version: 2,
    link: 'https://bookly.example/b/atelier-nord',
  }),
  'cancelled without a public page': forCustomer('cancelled', { version: 2, link: null }),
  'team: new booking': forTeam('confirmation'),
  'team: moved': forTeam('rescheduled'),
  'team: cancelled': forTeam('cancelled'),
  invitation: {
    business,
    content: { kind: 'invitation', role: 'staff', link: 'https://bookly.example/invite/token' },
  },
  'time off requested': {
    business,
    content: {
      ...{ kind: 'time_off', type: 'time_off_requested', staff: 'Maren Lindholm', ...days },
      link: staffPage,
    },
  },
  'time off approved': {
    business,
    content: {
      ...{ kind: 'time_off', type: 'time_off_approved', staff: 'Maren Lindholm', ...days },
      link: staffPage,
    },
  },
  'time off declined': {
    business,
    content: {
      ...{ kind: 'time_off', type: 'time_off_declined', staff: 'Maren Lindholm', ...days },
      ...{ endsOn: '2027-01-12', startMin: 840, endMin: 960, link: staffPage },
    },
  },
};
