'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancellationText,
  dateIn,
  latePaymentText,
  type BookingPageResponse,
  type PaymentResponse,
} from '@bookly/shared';
import { DoneView } from '@/components/booking-page/done-view';
import { BookingSummary } from '@/components/booking/booking-summary';
import { findManageToken } from '@/lib/booking/manage-token';
import { paymentLines } from '@/lib/booking/payment-lines';
import { formatDay, formatPrice, formatTime } from '@/lib/format';
import { loadPage } from '@/lib/load-page';
import { releaseTime } from '../_lib/actions';
import { useConfirmation } from '../_lib/use-confirmation';
import { useSecondsLeft } from '../_lib/use-seconds-left';
import { CardForm } from './card-form';
import { Closed, Confirming, Expired, NotBooked } from './results';

const LOCALE = 'en-GB';

interface PaymentProps {
  id: string;
  business: BookingPageResponse;
  payment: PaymentResponse;
  publishableKey: string;
}

export function Payment({ id, business, payment, publishableKey }: PaymentProps) {
  const { slug, timezone, today } = business;
  const { dueMinor, priceMinor, currency, policies, service, staff, stripe } = payment;
  const [state, setState] = useState(payment.state);
  const [isPaying, setIsPaying] = useState(false);
  const secondsLeft = useSecondsLeft(payment.expiresInSec);
  const bookingPath = `/b/${encodeURIComponent(slug)}` as const;
  const { isSlow } = useConfirmation(
    `${bookingPath}/pay/${id}/status`,
    state === 'confirming',
    useCallback((decided) => setState(decided), []),
  );
  // Someone who is paying right now finishes first. A late payment can still count.
  const view = state === 'open' && secondsLeft === 0 && !isPaying ? 'expired' : state;

  useEffect(() => {
    // A bank that asked on its own page adds a secret to the address.
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    // With the back button, the browser can show this page exactly as it was left.
    const onShow = ({ persisted }: PageTransitionEvent) => {
      if (persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  // A new view starts at its top, for the eyes and for screen readers.
  const heading = useRef<HTMLHeadingElement>(null);
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('[data-view]')?.scrollIntoView({ block: 'start' });
  }, [view]);
  const chooseAgain = () => loadPage(bookingPath);

  if (view === 'booked') {
    return (
      <DoneView
        {...{ business: { ...business, policies }, heading }}
        booked={{ ...payment, paidMinor: dueMinor, manageToken: findManageToken(id) }}
        onAgain={chooseAgain}
      />
    );
  }
  if (view === 'expired') return <Expired {...{ heading }} onAgain={chooseAgain} />;
  if (view === 'closed') return <Closed {...{ heading }} onAgain={chooseAgain} />;
  if (view === 'not_booked') return <NotBooked {...{ heading, business }} />;
  if (view === 'confirming' || !stripe) return <Confirming {...{ heading, isSlow }} />;

  const clock = (time: string) => formatTime(new Date(time), timezone, LOCALE);
  return (
    <div
      data-view
      className="grid scroll-mt-section items-start gap-section lg:grid-cols-[1fr_380px]"
    >
      <CardForm
        {...{ stripe, publishableKey, secondsLeft, heading, isPaying }}
        amount={formatPrice(dueMinor, currency, LOCALE)}
        onPaying={setIsPaying}
        onPaid={() => setState('confirming')}
        onRelease={async () => {
          const problem = await releaseTime(slug, id);
          if (!problem) chooseAgain();
          return problem;
        }}
      />
      <div className="lg:sticky lg:top-section">
        <BookingSummary
          {...{ service }}
          time={`${clock(payment.startsAt)}–${clock(payment.endsAt)}`}
          day={formatDay(dateIn(timezone, new Date(payment.startsAt)), today, LOCALE)}
          staff={{ name: staff.name, photo: staff.photoUrl ?? undefined }}
          total={{ label: 'Total', amount: formatPrice(priceMinor, currency, LOCALE) }}
          lines={paymentLines({ priceMinor, onlineMinor: dueMinor, currency }, 'Pay now')}
          note={`${cancellationText(policies)} ${latePaymentText(policies)}`}
        />
      </div>
    </div>
  );
}
