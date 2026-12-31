'use client';

import { useId, useState, useTransition } from 'react';
import type { AppointmentInfo } from '@/components/calendar/appointment-details';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/notice';
import { changeAppointment, type AppointmentChange } from '../_lib/appointment-actions';

interface AppointmentButtonsProps {
  businessId: string;
  appointment: AppointmentInfo;
  /** In milliseconds. */
  now: number;
  onMove: () => void;
}

/** What can be done with an appointment. What is not possible any more has no button. */
export function AppointmentButtons(props: AppointmentButtonsProps) {
  const { businessId, appointment, now, onMove } = props;
  const { id, status, startsAt, customer, hasEmail, paid, day, time } = appointment;
  const [isCancelling, setIsCancelling] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const reasonId = useId();
  const hasStarted = Date.parse(startsAt) <= now;

  const change = (what: AppointmentChange) =>
    startTransition(async () => {
      const problem = await changeAppointment(businessId, id, what);
      startTransition(() => setError(problem));
    });

  if (status === 'held' || status === 'cancelled') return null;
  return (
    <div className="flex flex-col gap-gutter-sm">
      {error && <Notice tone="error" title={error} />}
      {status === 'confirmed' && (
        <>
          <Button variant="secondary" onClick={onMove}>
            Reschedule
          </Button>
          <Button variant="destructive" onClick={() => setIsCancelling(true)}>
            Cancel appointment
          </Button>
        </>
      )}
      {status === 'no_show' ? (
        <Button
          variant="neutral"
          pendingLabel={isPending && 'Saving…'}
          onClick={() => change('undo-no-show')}
        >
          Undo no-show
        </Button>
      ) : (
        <Button
          variant="neutral"
          disabled={!hasStarted}
          aria-describedby={hasStarted ? undefined : reasonId}
          pendingLabel={isPending && 'Saving…'}
          onClick={() => change('no-show')}
        >
          Mark no-show
        </Button>
      )}
      {status === 'confirmed' && !hasStarted && (
        <p id={reasonId} className="text-label-md text-on-surface-variant">
          A no-show can be marked once the appointment has started.
        </p>
      )}
      <ConfirmDialog
        open={isCancelling}
        onOpenChange={setIsCancelling}
        title="Cancel this appointment?"
        confirmLabel="Cancel appointment"
        pendingLabel="Cancelling…"
        cancelLabel="Keep it"
        onConfirm={() => changeAppointment(businessId, id, 'cancel')}
      >
        {customer}, {day}, {time}. This cannot be undone.{' '}
        {hasEmail
          ? 'We tell the customer by email.'
          : 'We have no email address, so please contact the customer.'}
        {paid && (
          <span className="mt-gutter-md block">
            The customer paid {paid} online. Refund it in your Stripe Dashboard: Bookly does not do
            that yet.
          </span>
        )}
      </ConfirmDialog>
    </div>
  );
}
