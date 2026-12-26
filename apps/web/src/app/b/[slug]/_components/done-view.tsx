import type { RefObject } from 'react';
import { dateIn, type BookedResponse, type BookingPageResponse } from '@bookly/shared';
import { CircleCheckIcon } from 'lucide-react';
import { BookingSummary } from '@/components/booking/booking-summary';
import { ContactDetails } from '@/components/booking/contact-details';
import { cancellationText } from '@/components/booking/policy-text';
import { Button } from '@/components/ui/button';
import { formatDay, formatPrice, formatTime } from '@/lib/format';

const LOCALE = 'en-GB';

interface DoneViewProps {
  business: BookingPageResponse;
  /** What the server stored, not what was chosen here */
  booked: BookedResponse;
  heading: RefObject<HTMLHeadingElement | null>;
  onAgain: () => void;
}

export function DoneView({ business, booked, heading, onAgain }: DoneViewProps) {
  const { timezone, today, name, policies } = business;
  const clock = (time: string) => formatTime(new Date(time), timezone, LOCALE);
  const day = dateIn(timezone, new Date(booked.startsAt));
  const { address, phone, contactEmail } = business;
  return (
    <div data-view className="mx-auto flex w-full max-w-xl scroll-mt-section flex-col gap-section">
      <div className="flex flex-col items-center gap-gutter-sm text-center">
        <CircleCheckIcon className="size-10 text-primary-strong" aria-hidden />
        <h2 ref={heading} tabIndex={-1} className="text-headline-lg outline-none">
          Your appointment is booked
        </h2>
        <p className="text-body-md text-on-surface-variant">
          Please write it down or take a screenshot. To change or cancel it, contact {name}.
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
        <ContactDetails {...{ address, phone, contactEmail }} />
      </BookingSummary>
      <Button variant="surface" className="self-center" onClick={onAgain}>
        Book another appointment
      </Button>
    </div>
  );
}
