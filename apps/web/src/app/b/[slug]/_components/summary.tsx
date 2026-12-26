import type { ReactNode } from 'react';
import type { BookingPageResponse } from '@bookly/shared';
import { BookingSummary } from '@/components/booking/booking-summary';
import { cancellationText } from '@/components/booking/policy-text';
import { formatDay, formatPrice, formatTime } from '@/lib/format';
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
  const isFree = service.priceMinor === 0;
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
      total={{ label: 'Total', amount: formatPrice(service.priceMinor, currency, LOCALE) }}
      note={`${isFree ? '' : 'You pay at your appointment. '}${cancellationText(policies)}`}
    >
      {children}
    </BookingSummary>
  );
}
