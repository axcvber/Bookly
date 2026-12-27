'use client';

import { useEffect, useOptimistic, useState, useTransition } from 'react';
import { dateIn, minuteIn } from '@bookly/shared';
import { XIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { AppointmentDetails } from '@/components/calendar/appointment-details';
import { CalendarGrid } from '@/components/calendar/calendar-grid';
import { Button } from '@/components/ui/button';
import { Modal, ModalHeader } from '@/components/ui/modal';
import { Panel } from '@/components/ui/panel';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useNow } from '@/hooks/use-now';
import { useRefreshOnReturn } from '@/hooks/use-refresh-on-return';
import { cn } from '@/lib/cn';
import type { LoadedCalendar } from '../_lib/load-calendar';
import { pathOf, type CalendarPlace } from '../_lib/place';
import { titleOf, Toolbar } from './toolbar';

export function Calendar({ calendar }: { calendar: LoadedCalendar }) {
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
  const chosen = selected.flatMap((id) => details[id] ?? []);
  const title = chosen.length > 1 ? `${chosen.length} cancelled appointments` : 'Appointment';
  const content = chosen.map((appointment) => (
    <AppointmentDetails
      key={appointment.id}
      appointment={appointment}
      statusLabel={labelOf(appointment.id)}
    />
  ));
  const isShown = isOpen && chosen.length > 0;
  const close = () => setIsOpen(false);
  const select = (ids: string[]) => {
    setIsOpen(!isShown || ids.join() !== selected.join());
    setSelected(ids);
  };
  const minute = minuteIn(timezone, new Date(now));
  const hasToday = columns.some(({ isToday }) => isToday);

  return (
    <>
      <Toolbar {...{ today, staff }} place={target} onChange={go} />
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
      </Modal>
    </>
  );
}
