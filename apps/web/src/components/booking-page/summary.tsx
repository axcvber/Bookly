import type { ReactNode } from 'react';
import { type BookingPageResponse, cancellationText, latePaymentText } from '@bookly/shared';
import { BookingSummary } from '@/components/booking/booking-summary';
import { formatDay, formatPrice, formatTime } from '@/lib/format';
import { paymentLines } from '@/lib/booking/payment-lines';
import { groupByDate } from '@/lib/booking/times';

const LOCALE = 'en-GB';

interface SummaryProps {
  business: BookingPageResponse;
  service: BookingPageResponse['services'][number];
  /** Undefined for "anyone available" */
  staff: { name: string; photoUrl: string | null } | undefined;
  startsAt: string | null;
  children?: ReactNode;
}

export function Summary({ business, service, staff, startsAt, children }: SummaryProps) {
  const { timezone, currency, policies, today } = business;
  const clock = (moment: number) => formatTime(new Date(moment), timezone, LOCALE);
  const start = startsAt ? Date.parse(startsAt) : undefined;
  const [day] = startsAt ? groupByDate([startsAt], timezone).keys() : [];
  const { priceMinor, dueMinor } = service;
  const notes = [
    priceMinor > 0 && dueMinor === 0 && 'You pay at your appointment.',
    cancellationText(policies),
    dueMinor > 0 && latePaymentText(policies),
  ];
  return (
    <BookingSummary
      time={
        start === undefined
          ? undefined
          : `${clock(start)}–${clock(start + service.durationMin * 60_000)}`
      }
      day={day && formatDay(day, today, LOCALE)}
      service={service.name}
      staff={staff && { name: staff.name, photo: staff.photoUrl ?? undefined }}
      total={{ label: 'Total', amount: formatPrice(priceMinor, currency, LOCALE) }}
      lines={paymentLines({ priceMinor, onlineMinor: dueMinor, currency }, 'Pay now')}
      note={notes.filter(Boolean).join(' ')}
    >
      {children}
    </BookingSummary>
  );
}
