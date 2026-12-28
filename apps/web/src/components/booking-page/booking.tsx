'use client';

import { useEffect, useRef, useState } from 'react';
import type { BookedResponse, BookingPageResponse } from '@bookly/shared';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { CalendarXIcon } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { BusinessHeader } from '@/components/booking/business-header';
import { ContactDetails } from '@/components/booking/contact-details';
import { EmptyState } from '@/components/ui/empty-state';
import { timesKey } from '@/hooks/use-times';
import { ChooseView } from './choose-view';
import { DetailsView } from './details-view';
import { DoneView } from './done-view';

export interface Choice {
  serviceId: string | null;
  /** Null for "anyone available" */
  staffId: string | null;
  /** In UTC */
  startsAt: string | null;
}

const DETAILS = '?step=details';

interface BookingProps {
  business: BookingPageResponse;
  /** For the people of the business: everything works, except booking itself. */
  isPreview?: boolean;
}

export function Booking({ business, isPreview = false }: BookingProps) {
  const [client] = useState(() => new QueryClient());
  const { name, address, logoUrl, coverUrl, services } = business;
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto flex max-w-booking flex-col gap-section px-page-margin pb-section sm:pt-section">
        <BusinessHeader {...{ name, address }} logo={logoUrl} cover={coverUrl} isPageTop />
        {services.length > 0 ? (
          <Steps {...{ business, isPreview }} />
        ) : (
          <NothingToBook {...{ business }} />
        )}
      </main>
    </QueryClientProvider>
  );
}

function NothingToBook({ business }: { business: BookingPageResponse }) {
  return (
    <>
      <EmptyState icon={CalendarXIcon} title="No online booking yet">
        You cannot book {business.name} online at the moment.
      </EmptyState>
      <ContactDetails {...business} />
    </>
  );
}

/** With one service or person there is nothing to choose. */
function firstChoice({ services }: BookingPageResponse): Choice {
  const [only] = services.length === 1 ? services : [];
  return { serviceId: only?.id ?? null, staffId: onlyStaff(only), startsAt: null };
}

export const onlyStaff = (service: { staffIds: string[] } | undefined) =>
  service?.staffIds.length === 1 ? (service.staffIds[0] ?? null) : null;

function Steps({ business, isPreview }: Required<BookingProps>) {
  const queries = useQueryClient();
  const step = useSearchParams().get('step');
  const [saved, setChoice] = useState(() => firstChoice(business));
  const [taken, setTaken] = useState<string>();
  const [booked, setBooked] = useState<{ result: BookedResponse; email: string }>();
  const heading = useRef<HTMLHeadingElement>(null);

  // The page can load again with other services, for example after a price changed.
  const service = business.services.find(({ id }) => id === saved.serviceId);
  const choice = service ? saved : { serviceId: null, staffId: null, startsAt: null };
  const view = booked
    ? 'done'
    : step === 'details' && service && choice.startsAt
      ? 'details'
      : 'choose';

  // A new view starts at its top, for the eyes and for screen readers.
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('[data-view]')?.scrollIntoView({ block: 'start' });
  }, [view]);

  // Without the step, so that Back and Reload do not open an empty form.
  const leaveDetails = () => window.history.replaceState(null, '', window.location.pathname);

  if (booked) {
    return (
      <DoneView
        {...{ business, heading, email: booked.email }}
        booked={booked.result}
        onAgain={() => {
          setChoice(firstChoice(business));
          setBooked(undefined);
        }}
      />
    );
  }
  if (view === 'details' && service && choice.startsAt) {
    return (
      <DetailsView
        {...{ business, service, heading, isPreview }}
        staffId={choice.staffId}
        startsAt={choice.startsAt}
        onBooked={(result, email) => {
          setBooked({ result, email });
          leaveDetails();
          void queries.invalidateQueries({ queryKey: [timesKey] });
        }}
        onTaken={(startsAt) => {
          setTaken(startsAt);
          setChoice({ ...choice, startsAt: null });
          leaveDetails();
          void queries.invalidateQueries({ queryKey: [timesKey] });
        }}
      />
    );
  }
  return (
    <ChooseView
      {...{ business, choice, taken, heading }}
      timesPath={isPreview ? '/preview/times' : `/b/${encodeURIComponent(business.slug)}/times`}
      onChange={(next) => {
        setTaken(undefined);
        setChoice(next);
      }}
      onContinue={() => window.history.pushState(null, '', DETAILS)}
    />
  );
}
