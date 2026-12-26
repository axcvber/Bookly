'use client';

import { useEffect, useRef, useState } from 'react';
import type { ManageResponse } from '@bookly/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { BusinessHeader } from '@/components/booking/business-header';
import { MoveView } from './move-view';
import { Overview, type Message } from './overview';

interface ManageProps {
  /** From the address. A secret: whoever has it can change the appointment. */
  token: string;
  appointment: ManageResponse;
}

export function Manage({ token, appointment }: ManageProps) {
  const [client] = useState(() => new QueryClient());
  const step = useSearchParams().get('step');
  const [message, setMessage] = useState<Message>();
  const heading = useRef<HTMLHeadingElement>(null);
  const { business, canMove } = appointment;
  const view = step === 'move' && canMove ? 'move' : 'overview';

  // A new view starts at its top, for the eyes and for screen readers.
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    lastView.current = view;
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('[data-view]')?.scrollIntoView({ block: 'start' });
  }, [view]);

  const { name, address, logoUrl, coverUrl } = business;
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto flex max-w-booking flex-col gap-section px-page-margin pb-section sm:pt-section">
        <BusinessHeader {...{ name, address }} logo={logoUrl} cover={coverUrl} isPageTop />
        {view === 'move' ? (
          <MoveView
            {...{ token, appointment, heading }}
            onDone={(result) => {
              setMessage(result);
              // Without the step, so that Back does not open the choice again.
              window.history.replaceState(null, '', window.location.pathname);
            }}
          />
        ) : (
          <Overview
            {...{ token, appointment, heading, message }}
            onMessage={setMessage}
            onMove={() => {
              setMessage(undefined);
              window.history.pushState(null, '', '?step=move');
            }}
          />
        )}
      </main>
    </QueryClientProvider>
  );
}
