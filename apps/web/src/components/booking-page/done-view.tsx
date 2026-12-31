import type { RefObject } from 'react';
import {
  dateIn,
  type BookedResponse,
  type BookingPageResponse,
  cancellationText,
  latePaymentText,
} from '@bookly/shared';
import { CircleCheckIcon } from 'lucide-react';
import Link from 'next/link';
import { BookingSummary } from '@/components/booking/booking-summary';
import { ContactDetails } from '@/components/booking/contact-details';
import { Button, buttonVariants } from '@/components/ui/button';
import { CopyField } from '@/components/ui/copy-field';
import { paymentLines } from '@/lib/booking/payment-lines';
import { formatDay, formatPrice, formatTime } from '@/lib/format';

const LOCALE = 'en-GB';

type Booked = Omit<BookedResponse, 'paymentId' | 'manageToken'> & {
  /** Left out when only the email has it. */
  manageToken?: string | undefined;
  paidMinor?: number;
};

interface DoneViewProps {
  business: BookingPageResponse;
  /** What the server stored, not what was chosen here */
  booked: Booked;
  /** Where the confirmation goes. Left out when this page does not know it. */
  email?: string;
  heading: RefObject<HTMLHeadingElement | null>;
  onAgain: () => void;
}

export function DoneView({ business, booked, email, heading, onAgain }: DoneViewProps) {
  const { timezone, today, policies } = business;
  const clock = (time: string) => formatTime(new Date(time), timezone, LOCALE);
  const day = dateIn(timezone, new Date(booked.startsAt));
  const { address, phone, contactEmail } = business;
  const { priceMinor, currency, paidMinor = 0, manageToken } = booked;
  const managePath = manageToken && `/manage/${manageToken}`;
  return (
    <div data-view className="mx-auto flex w-full max-w-xl scroll-mt-section flex-col gap-section">
      <div className="flex flex-col items-center gap-gutter-sm text-center">
        <CircleCheckIcon className="size-10 text-primary-strong" aria-hidden />
        <h2 ref={heading} tabIndex={-1} className="text-headline-lg outline-none">
          Your appointment is booked
        </h2>
        <p className="text-body-md text-on-surface-variant">
          We send a confirmation to{' '}
          {email ? <span className="wrap-anywhere">{email}</span> : 'your email address'}.{' '}
          {managePath
            ? 'If it does not arrive, use the link below to see, move or cancel your appointment.'
            : 'With the link in it you can see, move or cancel your appointment.'}
        </p>
      </div>
      <BookingSummary
        time={`${clock(booked.startsAt)}–${clock(booked.endsAt)}`}
        day={formatDay(day, today, LOCALE)}
        service={booked.service}
        staff={{ name: booked.staff.name, photo: booked.staff.photoUrl ?? undefined }}
        total={{
          label: 'Total',
          amount: formatPrice(priceMinor, currency, LOCALE),
        }}
        lines={paymentLines({ priceMinor, onlineMinor: paidMinor, currency }, 'Paid online')}
        note={[cancellationText(policies), paidMinor > 0 && latePaymentText(policies)]
          .filter(Boolean)
          .join(' ')}
      >
        {managePath && (
          <CopyField
            label="Your link"
            copyLabel="Copy link"
            value={new URL(managePath, window.location.origin).toString()}
          />
        )}
        <ContactDetails {...{ address, phone, contactEmail }} />
      </BookingSummary>
      <div className="flex flex-wrap justify-center gap-gutter-md">
        {managePath && (
          <Link
            href={managePath}
            prefetch={false}
            className={buttonVariants({ variant: 'surface' })}
          >
            Manage appointment
          </Link>
        )}
        <Button variant="surface" onClick={onAgain}>
          Book another appointment
        </Button>
      </div>
    </div>
  );
}
