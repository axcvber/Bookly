import { currencyDigits } from '@bookly/shared';

/** What the worker knows about an email. The same as `ClaimedNotification`. */
export interface EmailContent {
  type: 'confirmation' | 'reminder' | 'rescheduled' | 'cancelled';
  isForCustomer: boolean;
  startsAt: Date;
  endsAt: Date;
  priceMinor: number;
  currency: string;
  service: string;
  staff: string;
  customer: { name: string; phone: string | null; email: string | null } | null;
  business: {
    name: string;
    timezone: string;
    address: string | null;
    phone: string | null;
    contactEmail: string | null;
  };
}

// Never the name of the customer in an email to a customer: anyone can book with the
// email of someone else and choose the name.
const texts = {
  customer: {
    confirmation: ['Your appointment at', 'Your appointment is booked.'],
    reminder: ['Reminder: your appointment at', 'This is a reminder of your appointment.'],
    rescheduled: ['New time for your appointment at', 'Your appointment has moved.'],
    cancelled: ['Cancelled: your appointment at', 'Your appointment is cancelled.'],
  },
  team: {
    confirmation: ['New booking', 'A customer booked an appointment.'],
    reminder: ['Reminder', 'This is a reminder of an appointment.'],
    rescheduled: ['Appointment moved', 'A customer moved an appointment.'],
    cancelled: ['Appointment cancelled', 'A customer cancelled an appointment.'],
  },
} as const;

/** Simple texts until the designed emails of step 4.5. */
export function writeEmail(content: EmailContent): { subject: string; text: string } {
  const { type, isForCustomer, startsAt, endsAt, service, staff, customer, business } = content;
  const { timezone } = business;
  const [subject, first] = texts[isForCustomer ? 'customer' : 'team'][type];
  const day = startsAt
    .toLocaleDateString('en-GB', { dateStyle: 'full', timeZone: timezone })
    .replace(',', '');
  const time = (moment: Date) =>
    moment.toLocaleTimeString('en-GB', { timeStyle: 'short', timeZone: timezone });
  const lines = [
    first,
    '',
    service,
    `${day}, ${time(startsAt)}–${time(endsAt)}`,
    `With ${staff}`,
    ...(content.priceMinor > 0 ? [writePrice(content)] : []),
    ...(customer
      ? ['', ...[customer.name, customer.phone, customer.email].filter((line) => line !== null)]
      : []),
    ...(isForCustomer
      ? [
          '',
          ...[business.name, business.address, business.phone, business.contactEmail].filter(
            (line) => line !== null,
          ),
        ]
      : []),
  ];
  return {
    subject: isForCustomer
      ? `${subject} ${oneLine(business.name)}`
      : `${subject}: ${oneLine(service)}, ${day}, ${time(startsAt)}`,
    text: `${lines.join('\n')}\n`,
  };
}

const oneLine = (text: string) => text.replaceAll(/\s+/g, ' ').trim();

function writePrice({ priceMinor, currency }: EmailContent): string {
  const digits = currencyDigits(currency);
  return (priceMinor / 10 ** digits).toLocaleString('en-GB', {
    ...{ style: 'currency', currency },
    ...{ minimumFractionDigits: digits, maximumFractionDigits: digits },
  });
}
