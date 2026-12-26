import { useRef, useState, useTransition, type RefObject } from 'react';
import type { ManageResponse } from '@bookly/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeftIcon } from 'lucide-react';
import { BookingBar } from '@/components/booking/booking-bar';
import { BookingSummary } from '@/components/booking/booking-summary';
import { Section } from '@/components/booking/section';
import { StaffChoice } from '@/components/booking/staff-choice';
import { TakenNotice, TimePicker } from '@/components/booking/time-picker';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { useIsVisible } from '@/hooks/use-is-visible';
import { useTimePicker } from '@/hooks/use-time-picker';
import { timesKey } from '@/hooks/use-times';
import { formatPrice } from '@/lib/format';
import { moveAppointment } from '../_lib/actions';
import { describeMoment, describeTime } from '../_lib/texts';
import type { Message } from './overview';

const LOCALE = 'en-GB';

interface MoveViewProps {
  token: string;
  appointment: ManageResponse;
  heading: RefObject<HTMLHeadingElement | null>;
  onDone: (message: Message) => void;
}

export function MoveView({ token, appointment, heading, onDone }: MoveViewProps) {
  const { business, staffChoices, service, priceMinor, currency } = appointment;
  const { timezone, today } = business;
  const queries = useQueryClient();
  const [staffId, setStaffId] = useState(() => {
    // The person may have left. With one other person there is nothing to choose.
    const isThere = staffChoices.some(({ id }) => id === appointment.staff.id);
    if (isThere) return appointment.staff.id;
    return staffChoices.length === 1 ? (staffChoices[0]?.id ?? null) : null;
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const [taken, setTaken] = useState<string>();
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const picker = useTimePicker({
    source: {
      path: `/manage/${encodeURIComponent(token)}/times`,
      query: staffId ? { staffId } : null,
    },
    ...{ timezone, today, startsAt: chosen, taken, near: appointment.startsAt },
    onChange: (startsAt) => {
      setTaken(undefined);
      setError(undefined);
      setChosen(startsAt);
    },
  });
  const { startsAt } = picker;
  const staff = staffChoices.find(({ id }) => id === staffId);

  const moveButton = useRef<HTMLButtonElement>(null);
  const isButtonVisible = useIsVisible(moveButton);

  const length = Date.parse(appointment.endsAt) - Date.parse(appointment.startsAt);
  const next = startsAt
    ? describeTime({
        ...{ startsAt, business },
        endsAt: new Date(Date.parse(startsAt) + length).toISOString(),
      })
    : undefined;

  const move = () =>
    startTransition(async () => {
      if (!startsAt || !staffId) return;
      const result = await moveAppointment(token, { startsAt, staffId });
      startTransition(() => {
        if (result.isTaken) {
          setTaken(startsAt);
          setChosen(null);
          heading.current?.focus({ preventScroll: true });
          heading.current?.closest('[data-view]')?.scrollIntoView({ block: 'start' });
        } else if (result.error) {
          setError(result.error);
        } else {
          onDone({ tone: 'info', title: 'Your appointment was moved' });
        }
        void queries.invalidateQueries({ queryKey: [timesKey] });
      });
    });

  return (
    <div
      data-view
      className="grid scroll-mt-section items-start gap-section lg:grid-cols-[1fr_380px]"
    >
      {/* What gets the focus stays clear of the floating bar. */}
      <div className="flex min-w-0 flex-col gap-section max-lg:[&_button]:scroll-mb-28 max-lg:[&_input]:scroll-mb-28">
        <div className="flex flex-col items-start gap-gutter-md">
          <Button variant="surface" onClick={() => window.history.back()}>
            <ChevronLeftIcon aria-hidden />
            Back
          </Button>
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-headline-md outline-none lg:text-headline-lg"
          >
            Move your appointment
          </h2>
        </div>
        {taken && <TakenNotice {...{ taken, business, picker }} />}
        {staffChoices.length === 0 ? (
          <Notice title="Nobody can take over this appointment online">
            Please contact {business.name} to move it.
          </Notice>
        ) : (
          staffChoices.length > 1 && (
            <Section title="Who would you like?">
              <StaffChoice
                staff={staffChoices}
                value={staffId}
                // The week and day stay, to compare people.
                onChange={(id) => {
                  setStaffId(id);
                  setChosen(null);
                }}
              />
            </Section>
          )
        )}
        {staffId && (
          <Section title="Pick a new time">
            <TimePicker {...{ business, picker }} />
          </Section>
        )}
      </div>
      <div className="lg:sticky lg:top-section">
        <BookingSummary
          time={next?.time}
          day={next?.day}
          service={service}
          staff={staff ? { name: staff.name, photo: staff.photoUrl ?? undefined } : null}
          total={{ label: 'Total', amount: formatPrice(priceMinor, currency, LOCALE) }}
        >
          <p className="text-body-md text-on-surface-variant">
            Until now: {describeMoment(appointment.startsAt, business)}, with{' '}
            {appointment.staff.name}
          </p>
          {error && <Notice tone="error" title={error} />}
          <Button
            ref={moveButton}
            className="w-full"
            disabled={!startsAt}
            pendingLabel={isPending && 'Moving…'}
            onClick={move}
          >
            Move appointment
          </Button>
        </BookingSummary>
      </div>
      {startsAt && !isButtonVisible && (
        <BookingBar
          time={describeMoment(startsAt, business)}
          detail={staff ? `With ${staff.name}` : ''}
          // To see the old and the new time together first.
          onContinue={() => {
            moveButton.current?.scrollIntoView({ block: 'end' });
            moveButton.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
