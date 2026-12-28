import type { RefObject } from 'react';
import {
  dateIn,
  type BookedResponse,
  type BookingPageResponse,
  cancellationText,
} from '@bookly/shared';
import { CircleCheckIcon } from 'lucide-react';
import Link from 'next/link';
import { BookingSummary } from '@/components/booking/booking-summary';
import { ContactDetails } from '@/components/booking/contact-details';
import { Button, buttonVariants } from '@/components/ui/button';
import { CopyField } from '@/components/ui/copy-field';
import { formatDay, formatPrice, formatTime } from '@/lib/format';

const LOCALE = 'en-GB';

interface DoneViewProps {
  business: BookingPageResponse;
  /** What the server stored, not what was chosen here */
  booked: BookedResponse;
  /** Where the confirmation goes. */
  email: string;
  heading: RefObject<HTMLHeadingElement | null>;
  onAgain: () => void;
}

export function DoneView({ business, booked, email, heading, onAgain }: DoneViewProps) {
  const { timezone, today, policies } = business;
  const clock = (time: string) => formatTime(new Date(time), timezone, LOCALE);
  const day = dateIn(timezone, new Date(booked.startsAt));
  const { address, phone, contactEmail } = business;
  const managePath = `/manage/${booked.manageToken}`;
  return (
    <div data-view className="mx-auto flex w-full max-w-xl scroll-mt-section flex-col gap-section">
      <div className="flex flex-col items-center gap-gutter-sm text-center">
        <CircleCheckIcon className="size-10 text-primary-strong" aria-hidden />
        <h2 ref={heading} tabIndex={-1} className="text-headline-lg outline-none">
          Your appointment is booked
        </h2>
        <p className="text-body-md text-on-surface-variant">
          We send a confirmation to <span className="wrap-anywhere">{email}</span>. If it does not
          arrive, use the link below to see, move or cancel your appointment.
        </p>
      </div>
      <BookingSummary
        time={`${clock(booked.startsAt)}–${clock(booked.endsAt)}`}
        day={formatDay(day, today, LOCALE)}
        service={booked.service}
        staff={{ name: booked.staff.name, photo: booked.staff.photoUrl ?? undefined }}
        total={{
          label: 'Total',
          amount: formatPrice(booked.priceMinor, booked.currency, LOCALE),
        }}
        note={cancellationText(policies)}
      >
        <CopyField
          label="Your link"
          copyLabel="Copy link"
          value={new URL(managePath, window.location.origin).toString()}
        />
        <ContactDetails {...{ address, phone, contactEmail }} />
      </BookingSummary>
      <div className="flex flex-wrap justify-center gap-gutter-md">
        <Link href={managePath} prefetch={false} className={buttonVariants({ variant: 'surface' })}>
          Manage appointment
        </Link>
        <Button variant="surface" onClick={onAgain}>
          Book another appointment
        </Button>
      </div>
    </div>
  );
}
