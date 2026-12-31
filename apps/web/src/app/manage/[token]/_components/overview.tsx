import { useState, type RefObject } from 'react';
import type { ManageResponse } from '@bookly/shared';
import Link from 'next/link';
import { BookingSummary } from '@/components/booking/booking-summary';
import { ContactDetails } from '@/components/booking/contact-details';
import { TimeZoneNote } from '@/components/booking/time-zone-note';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/notice';
import { paymentLines } from '@/lib/booking/payment-lines';
import { formatPrice } from '@/lib/format';
import { cancelAppointment } from '../_lib/actions';
import { cancelText, changesText, describeMoment, describeTime } from '../_lib/texts';

const LOCALE = 'en-GB';

const titles: Record<ManageResponse['state'], string> = {
  upcoming: 'Your appointment',
  held: 'Your appointment is not confirmed yet',
  cancelled: 'Your appointment is cancelled',
  expired: 'This booking was not completed',
  over: 'This appointment is over',
};

export interface Message {
  tone: 'info' | 'error';
  title: string;
}

interface OverviewProps {
  token: string;
  appointment: ManageResponse;
  heading: RefObject<HTMLHeadingElement | null>;
  /** What just happened */
  message: Message | undefined;
  onMessage: (message: Message | undefined) => void;
  onMove: () => void;
}

export function Overview(props: OverviewProps) {
  const { token, appointment, heading, message, onMessage, onMove } = props;
  const { state, service, staff, startsAt, priceMinor, paidMinor, currency, business } =
    appointment;
  const { canCancel, canMove } = appointment;
  const { address, phone, contactEmail } = business;
  const [isCancelling, setIsCancelling] = useState(false);
  const { day, time } = describeTime(appointment);
  const isOpen = state === 'upcoming';
  return (
    <div data-view className="mx-auto flex w-full max-w-xl scroll-mt-section flex-col gap-section">
      <h2 ref={heading} tabIndex={-1} className="text-center text-headline-lg outline-none">
        {titles[state]}
      </h2>
      {message && <Notice {...message} />}
      <BookingSummary
        {...{ time, day, service }}
        staff={{ name: staff.name, photo: staff.photoUrl ?? undefined }}
        // Otherwise it would look as if it still had to be paid.
        {...(state !== 'cancelled' &&
          state !== 'expired' && {
            total: { label: 'Total', amount: formatPrice(priceMinor, currency, LOCALE) },
            lines: paymentLines({ priceMinor, onlineMinor: paidMinor, currency }, 'Paid online'),
          })}
        {...(isOpen && { note: changesText(appointment) })}
      >
        <TimeZoneNote timeZone={business.timezone} name={business.name} moment={startsAt} />
        <ContactDetails {...{ address, phone, contactEmail }} />
        {(canMove || canCancel) && (
          <div className="flex gap-gutter-md max-sm:flex-col-reverse sm:*:flex-1">
            {canCancel && (
              <Button variant="neutral" onClick={() => setIsCancelling(true)}>
                Cancel appointment
              </Button>
            )}
            {canMove && <Button onClick={onMove}>Move appointment</Button>}
          </div>
        )}
      </BookingSummary>
      {!isOpen && (
        <Link
          href={`/b/${business.slug}`}
          className={buttonVariants({ variant: 'surface', className: 'self-center' })}
        >
          {state === 'held' || state === 'expired' ? 'Back to booking' : 'Book again'}
        </Link>
      )}
      <ConfirmDialog
        open={isCancelling}
        onOpenChange={setIsCancelling}
        // The button is gone afterwards.
        returnFocusTo={heading}
        title="Cancel this appointment?"
        confirmLabel="Cancel appointment"
        pendingLabel="Cancelling…"
        cancelLabel="Keep it"
        onConfirm={async () => {
          const error = await cancelAppointment(token);
          if (!error) onMessage(undefined);
          return error;
        }}
      >
        {service} on {describeMoment(startsAt, business)}. {cancelText(appointment)}
      </ConfirmDialog>
    </div>
  );
}
