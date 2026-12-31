import type { ReactNode, RefObject } from 'react';
import type { BookingPageResponse } from '@bookly/shared';
import { CircleAlertIcon, ClockIcon, HourglassIcon, type LucideIcon } from 'lucide-react';
import { ContactDetails } from '@/components/booking/contact-details';
import { Button } from '@/components/ui/button';

type Heading = RefObject<HTMLHeadingElement | null>;

interface ResultProps {
  heading: Heading;
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
}

function Result({ heading, icon: Icon, title, text, children }: ResultProps) {
  return (
    <div data-view className="mx-auto flex w-full max-w-xl scroll-mt-section flex-col gap-section">
      <div className="flex flex-col items-center gap-gutter-sm text-center">
        <Icon className="size-10 text-primary-strong" aria-hidden />
        <h2 ref={heading} tabIndex={-1} className="text-headline-lg outline-none">
          {title}
        </h2>
        <p role="status" className="text-body-md text-on-surface-variant">
          {text}
        </p>
      </div>
      {children}
    </div>
  );
}

/** Paid. Our server has not heard it from Stripe yet. */
export function Confirming({ heading, isSlow }: { heading: Heading; isSlow: boolean }) {
  if (!isSlow) {
    return (
      <Result
        {...{ heading }}
        icon={HourglassIcon}
        title="Confirming your payment…"
        text="This usually takes a few seconds. Please do not pay again."
      />
    );
  }
  return (
    <Result
      {...{ heading }}
      icon={HourglassIcon}
      title="This takes longer than usual"
      text="Your payment is on its way. We send you an email as soon as your appointment is booked, so you can close this page. Please do not pay again."
    >
      <Button variant="surface" className="self-center" onClick={() => window.location.reload()}>
        Check again
      </Button>
    </Result>
  );
}

export function Expired({ heading, onAgain }: { heading: Heading; onAgain: () => void }) {
  return (
    <Result
      {...{ heading }}
      icon={ClockIcon}
      title="Your time is no longer held"
      text="Nothing was booked, and you did not pay anything. The time may still be free."
    >
      <Button className="self-center" onClick={onAgain}>
        Choose a time
      </Button>
    </Result>
  );
}

/** Booked and paid, but cancelled or over since then. */
export function Closed({ heading, onAgain }: { heading: Heading; onAgain: () => void }) {
  return (
    <Result
      {...{ heading }}
      icon={ClockIcon}
      title="This appointment is cancelled or over"
      text="There is nothing left to pay here. The link in our emails shows what happened to it."
    >
      <Button className="self-center" onClick={onAgain}>
        Book again
      </Button>
    </Result>
  );
}

export function NotBooked({
  heading,
  business,
}: {
  heading: Heading;
  business: BookingPageResponse;
}) {
  const { name, address, phone, contactEmail } = business;
  return (
    <Result
      {...{ heading }}
      icon={CircleAlertIcon}
      title="Your payment came too late"
      text={`Someone else has this time now, so nothing was booked. ${name} has your payment. Please contact them to get it back or to find another time.`}
    >
      <div className="rounded-panel bg-surface-container-lowest p-panel-pad empty:hidden">
        <ContactDetails {...{ address, phone, contactEmail }} />
      </div>
    </Result>
  );
}
