'use client';

import { useEffect, useOptimistic, useState, useTransition } from 'react';
import { dateIn, minuteIn, type BookingChoicesResponse } from '@bookly/shared';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { XIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { AppointmentDetails } from '@/components/calendar/appointment-details';
import { goneLabel } from '@/components/calendar/appointment-block';
import { CalendarGrid } from '@/components/calendar/calendar-grid';
import { Button } from '@/components/ui/button';
import { Modal, ModalHeader } from '@/components/ui/modal';
import { Panel } from '@/components/ui/panel';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useNow } from '@/hooks/use-now';
import { useRefreshOnReturn } from '@/hooks/use-refresh-on-return';
import { timesKey } from '@/hooks/use-times';
import { cn } from '@/lib/cn';
import type { LoadedCalendar } from '../_lib/load-calendar';
import { pathOf, rangeOf, type CalendarPlace } from '@/lib/calendar/place';
import { useLiveCalendar } from '../_lib/use-live-calendar';
import { AppointmentButtons } from './appointment-buttons';
import { AppointmentDialog, type AppointmentPlace } from './appointment-dialog';
import { titleOf, Toolbar } from './toolbar';

interface CalendarProps {
  businessId: string;
  calendar: LoadedCalendar;
  choices: BookingChoicesResponse;
}

export function Calendar(props: CalendarProps) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <CalendarView {...props} />
    </QueryClientProvider>
  );
}

function CalendarView({ businessId, calendar, choices }: CalendarProps) {
  const { place, personId, timezone, today, staff, columns, details, holds } = calendar;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // The toolbar follows every click at once, also when several come quickly.
  const [target, setTarget] = useOptimistic(place);
  const [selected, setSelected] = useState<string[]>([]);
  // Apart from what is selected, so that a modal is not empty while it fades out.
  const [isOpen, setIsOpen] = useState(false);
  const isWide = useMediaQuery('(min-width: 64rem)');
  useRefreshOnReturn();
  const queries = useQueryClient();
  useLiveCalendar(businessId, () => {
    router.refresh();
    // The free times of an open form. What is typed there stays.
    void queries.invalidateQueries({ queryKey: [timesKey] });
  });

  const now = useNow(calendar.now);
  const runOut = Object.keys(holds).filter((id) => (holds[id] ?? 0) <= now).length;
  const isOutdated = runOut > 0 || dateIn(timezone, new Date(now)) !== today;
  useEffect(() => {
    if (isOutdated) router.refresh();
  }, [isOutdated, router]);

  const go = (next: CalendarPlace) =>
    startTransition(() => {
      setTarget(next);
      router.push(pathOf(next, today), { scroll: false });
    });

  const labelOf = (id: string) => {
    const expiresAt = holds[id];
    if (expiresAt === undefined) return undefined;
    return `Held, ${Math.max(1, Math.ceil((expiresAt - now) / 60_000))} min`;
  };
  // A new one, or the ID of the one that moves. The form stays while it fades out.
  const [form, setForm] = useState<{ moving?: string }>({});
  const [isFormOpen, setIsFormOpen] = useState(false);
  const openForm = (next: { moving?: string }) => {
    setForm(next);
    setIsFormOpen(true);
  };
  /** Goes to where it is now, and shows it. */
  const showSaved = ({ id, date, staffId }: AppointmentPlace) => {
    const { from, to } = rangeOf(place);
    const isInView = from <= date && date <= to;
    const isInColumn = place.view === 'day' || staffId === personId;
    if (!isInView || !isInColumn) go({ ...place, date, staffId });
    if (!isWide) return;
    setSelected([id]);
    setIsOpen(true);
  };
  const chosen = selected.flatMap((id) => details[id] ?? []);
  const title = chosen.length > 1 ? goneLabel(chosen.map(({ status }) => status)) : 'Appointment';
  const content = chosen.map((appointment) => (
    <div key={appointment.id} className="flex flex-col gap-gutter-lg">
      <AppointmentDetails appointment={appointment} statusLabel={labelOf(appointment.id)} />
      <AppointmentButtons
        {...{ businessId, appointment, now }}
        onMove={() => openForm({ moving: appointment.id })}
      />
    </div>
  ));
  const isShown = isOpen && chosen.length > 0;
  const close = () => setIsOpen(false);
  const select = (ids: string[]) => {
    setIsOpen(!isShown || ids.join() !== selected.join());
    setSelected(ids);
  };
  const moving = form.moving ? details[form.moving] : undefined;
  // On a phone it opens on top of the modal with the appointment.
  const dialog = (!form.moving || moving) && (
    <AppointmentDialog
      open={isFormOpen}
      onOpenChange={setIsFormOpen}
      {...{ businessId, timezone, today, choices }}
      date={place.date}
      staffId={place.view === 'week' ? personId : (place.staffId ?? undefined)}
      {...(moving && { moving })}
      onSaved={showSaved}
    />
  );
  const minute = minuteIn(timezone, new Date(now));
  const hasToday = columns.some(({ isToday }) => isToday);

  return (
    <>
      <Toolbar
        {...{ today, staff }}
        place={target}
        onChange={go}
        onAdd={choices.services.length > 0 ? () => openForm({}) : undefined}
      />
      <div className="flex items-start gap-gutter-lg">
        <CalendarGrid
          // Another day or person starts again at the right hour.
          key={pathOf(place, today)}
          label={titleOf(place, today)}
          columns={columns.map((column) => ({
            ...column,
            appointments: column.appointments.map((appointment) => {
              const statusLabel = labelOf(appointment.id);
              return { ...appointment, ...(statusLabel && { statusLabel }) };
            }),
          }))}
          phoneColumnId={place.view === 'day' ? personId : undefined}
          dayStart={calendar.dayStart}
          dayEnd={calendar.dayEnd}
          now={minute}
          startAt={hasToday ? minute : calendar.firstStart}
          locale="en-GB"
          selectedIds={isShown ? selected : []}
          onSelect={select}
          className={cn(
            // As high as the window, below the toolbar.
            'max-h-[calc(100dvh-9.5rem)] min-h-80 min-w-0 flex-1 transition-opacity duration-150',
            // Later than most answers, so that it does not flicker.
            isPending && 'opacity-50 delay-200',
          )}
        />
        {isWide && isShown && (
          <div className="max-h-[calc(100dvh-9.5rem)] w-[21.25rem] shrink-0 overflow-y-auto rounded-panel">
            <Panel
              title={title}
              actions={
                <Button variant="ghost" size="icon" aria-label="Close" onClick={close}>
                  <XIcon aria-hidden />
                </Button>
              }
            >
              {content}
            </Panel>
          </div>
        )}
      </div>
      <Modal open={!isWide && isShown} onOpenChange={(open) => !open && close()}>
        <ModalHeader title={title} />
        {content}
        {form.moving && dialog}
      </Modal>
      {(isWide || !form.moving) && dialog}
    </>
  );
}
