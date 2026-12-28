'use client';

import { useRef, useState, useTransition, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { dismissEmail, retryEmail } from '../_lib/reminder-actions';

export interface FailedEmail {
  id: string;
  /** Such as "Confirmation to Freja Lund" */
  title: string;
  /** Such as "Haircut with Maren, Tue 5 January, 10:15" */
  appointment: string;
  phone: string | null;
  reason: string;
}

/** Stays after the last one is gone, so that the focus and the message have a place. */
export function FailedEmails({
  businessId,
  emails,
}: {
  businessId: string;
  emails: FailedEmail[];
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [wasShown] = useState(emails.length > 0);
  if (emails.length === 0 && !wasShown) return null;
  return (
    <section id="emails" className="scroll-mt-gutter-lg">
      <Panel title="Emails not sent" titleRef={heading}>
        {emails.length === 0 ? (
          <p className="text-body-md text-on-surface-variant">
            Nothing left to do. Emails that you sent again are on their way.
          </p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {emails.map((email) => (
              <EmailRow key={email.id} {...{ businessId, email, heading }} />
            ))}
          </ul>
        )}
      </Panel>
    </section>
  );
}

function EmailRow({
  businessId,
  email: { id, title, appointment, phone, reason },
  heading,
}: {
  businessId: string;
  email: FailedEmail;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const [error, setError] = useState<string>();
  const [running, setRunning] = useState<'retry' | 'dismiss'>();
  const [isPending, startTransition] = useTransition();
  const run = (what: 'retry' | 'dismiss') => {
    setRunning(what);
    startTransition(async () => {
      const problem = await (what === 'retry' ? retryEmail : dismissEmail)(businessId, id);
      setError(problem);
      if (!problem) heading.current?.focus();
    });
  };
  const isBusy = (what: string) => isPending && running === what;
  return (
    <ListRow error={error}>
      <div className="min-w-40 flex-1">
        <p className="text-body-strong wrap-anywhere">{title}</p>
        <p className="text-label-md text-on-surface-variant wrap-anywhere">{appointment}</p>
        <p className="text-label-md text-on-surface-variant">{reason}</p>
        {phone && (
          <a
            href={`tel:${phone.replaceAll(/[^+\d]/g, '')}`}
            className="text-label-lg text-primary-strong"
          >
            {phone}
          </a>
        )}
      </div>
      <div className="flex flex-wrap gap-gutter-sm">
        <Button
          variant="surface"
          pendingLabel={isBusy('retry') && 'Sending…'}
          disabled={isBusy('dismiss')}
          onClick={() => run('retry')}
        >
          Try again<span className="sr-only">: {title}</span>
        </Button>
        <Button
          variant="surface"
          pendingLabel={isBusy('dismiss') && 'Dismissing…'}
          disabled={isBusy('retry')}
          onClick={() => run('dismiss')}
        >
          Dismiss<span className="sr-only">: {title}</span>
        </Button>
      </div>
    </ListRow>
  );
}
