import { cancellationText, latePaymentText } from '@bookly/shared';
import * as format from './format.js';
import { Button, Facts, Layout, Note, Paragraph } from './layout.js';
import type { AppointmentEmail, Business, InvitationEmail, TimeOffEmail } from './types.js';

// Never the name of the customer in an email to a customer: anyone can book with the
// email of someone else and choose the name.
const forCustomers = {
  confirmation: {
    title: 'Your appointment is booked',
    subject: 'Your appointment at',
    text: 'We look forward to seeing you.',
  },
  reminder: {
    title: 'Your appointment is coming up',
    subject: 'Reminder: your appointment at',
    text: 'This is a reminder of your appointment.',
  },
  rescheduled: {
    title: 'Your appointment has a new time',
    subject: 'New time for your appointment at',
    text: 'From now on, only this time counts.',
  },
  cancelled: {
    title: 'Your appointment is cancelled',
    subject: 'Cancelled: your appointment at',
    text: 'You do not have to do anything.',
  },
};
const forTeam = {
  confirmation: { title: 'New booking', text: 'A customer booked an appointment.' },
  reminder: { title: 'Reminder', text: 'This is a reminder of an appointment.' },
  rescheduled: { title: 'Appointment moved', text: 'A customer moved an appointment.' },
  cancelled: { title: 'Appointment cancelled', text: 'A customer cancelled an appointment.' },
};

interface Template {
  subject: string;
  element: React.ReactElement;
}

export function appointmentEmail(email: AppointmentEmail, business: Business): Template {
  const { type, isForCustomer, startsAt, endsAt, service, staff, link, customer } = email;
  const { timezone } = business;
  const day = format.day(startsAt, timezone);
  const start = format.time(startsAt, timezone);
  const facts = (
    <Facts
      lines={[
        service,
        // On its own, so that it does not break in the middle on a phone.
        day,
        `${start}–${format.time(endsAt, timezone)}`,
        `With ${staff}`,
        priceLine(email),
      ]}
    />
  );
  if (!isForCustomer) {
    const { title, text } = forTeam[type];
    return {
      subject: `${title}: ${service}, ${day}, ${start}`,
      element: (
        <Layout
          preview={`${service}, ${day}, ${start}`}
          title={title}
          footer={`You get this email because you work at ${business.name}, which uses Bookly.`}
        >
          <Paragraph>{text}</Paragraph>
          {facts}
          {customer && <Facts lines={[customer.name, customer.phone, customer.email]} />}
          {link && <Button href={link}>Open calendar</Button>}
        </Layout>
      ),
    };
  }
  const { title, subject, text } = forCustomers[type];
  const { address, phone, contactEmail, accentColor } = business;
  const isCancelled = type === 'cancelled';
  return {
    subject: `${subject} ${business.name}`,
    element: (
      <Layout
        preview={`${service}, ${day}, ${start}`}
        title={title}
        brand={business}
        footer={
          contactEmail
            ? `Sent by Bookly for ${business.name}. Your answer goes to ${business.name}.`
            : `Sent by Bookly for ${business.name}. Nobody reads answers to this email.`
        }
      >
        <Paragraph>{text}</Paragraph>
        {facts}
        {link && (
          <Button href={link} accentColor={accentColor}>
            {isCancelled ? 'Book again' : 'Manage appointment'}
          </Button>
        )}
        {!isCancelled && (
          <Note>
            {cancellationText(email.policies)}
            {email.paidMinor > 0 && ` ${latePaymentText(email.policies)}`}
          </Note>
        )}
        {(address ?? phone ?? contactEmail) && (
          <Facts lines={[business.name, address, phone, contactEmail]} />
        )}
      </Layout>
    ),
  };
}

function priceLine({ priceMinor, paidMinor, currency }: AppointmentEmail): string | null {
  if (priceMinor === 0) return null;
  const price = format.price(priceMinor, currency);
  if (paidMinor === 0) return price;
  return paidMinor === priceMinor
    ? `${price}, paid online`
    : `${price}, of which ${format.price(paidMinor, currency)} was paid online`;
}

const roles = { owner: 'an owner', admin: 'an admin', staff: 'a member of staff' };

export function invitationEmail({ role, link }: InvitationEmail, { name }: Business): Template {
  const title = `Join ${name} on Bookly`;
  return {
    subject: title,
    element: (
      <Layout
        preview={`You are invited to the team of ${name}.`}
        title={title}
        footer="Bookly is for businesses that take appointments."
      >
        <Paragraph>
          You are invited to the team of {name}, as {roles[role]}.
        </Paragraph>
        <Button href={link}>Accept invitation</Button>
        <Note>
          The link works once, for 7 days, and only with this email address. If you do not know{' '}
          {name}, ignore this email.
        </Note>
      </Layout>
    ),
  };
}

export function timeOffEmail(email: TimeOffEmail, business: Business): Template {
  const { type, staff, link } = email;
  const lines = format.days(email);
  const days = lines.join(', ');
  const { title, text, button } = {
    time_off_requested: {
      title: `${staff} asks for time off`,
      text: 'Approve or decline it in Bookly. You also find the reason there, if there is one.',
      button: 'See the request',
    },
    time_off_approved: {
      title: 'Your time off is approved',
      text: 'Nobody can book you in this time.',
      button: 'Open your schedule',
    },
    time_off_declined: {
      title: 'Your time off was declined',
      text: 'Your schedule stays as it is. Ask an owner or admin if you want to know why.',
      button: 'Open your schedule',
    },
  }[type];
  return {
    subject: `${title}: ${days}`,
    element: (
      <Layout
        preview={days}
        title={title}
        footer={`You get this email because you work at ${business.name}, which uses Bookly.`}
      >
        <Paragraph>{text}</Paragraph>
        <Facts lines={[...lines, business.name]} />
        <Button href={link}>{button}</Button>
      </Layout>
    ),
  };
}
