'use client';

import { Fragment, useEffect, useRef, type CSSProperties } from 'react';
import { CalendarOffIcon } from 'lucide-react';
import {
  AppointmentBlock,
  CancelledBlock,
  type AppointmentStatus,
} from '@/components/calendar/appointment-block';
import { staffClasses, type StaffColor } from '@/components/calendar/staff-colors';
import { Avatar } from '@/components/ui/avatar';
import {
  arrangeColumn,
  blockHeight,
  hoursBetween,
  place,
  type TimeSpan,
} from '@/components/calendar/calendar-layout';
import { cn } from '@/lib/cn';
import { formatMinutes, formatRange } from '@/lib/format';

/** Times are minutes after midnight on the business's wall clock. */
export interface CalendarAppointment extends TimeSpan {
  id: string;
  customer: string;
  service: string;
  status: AppointmentStatus;
  statusLabel?: string;
  /** When the real times differ from the part that is on this day. */
  time?: string;
  bufferBeforeMinutes?: number;
  bufferMinutes?: number;
}

export interface CalendarTimeOff extends TimeSpan {
  /** Default: "Time off" */
  title?: string;
  /** For example "All day". Default: the times. */
  time?: string;
}

/** A person, or a day of one person. */
export interface CalendarColumn {
  id: string;
  name: string;
  color: StaffColor;
  /** Left out for a day. */
  person?: { photo?: string | undefined };
  /** Whether the line of the current time goes through it. */
  isToday?: boolean;
  appointments: CalendarAppointment[];
  timeOff?: CalendarTimeOff[];
}

interface CalendarGridProps {
  /** For example "Tuesday 22 December" */
  label: string;
  columns: CalendarColumn[];
  /** The only column on small screens. Default: all, and it scrolls sideways. */
  phoneColumnId?: string | undefined;
  dayStart: number;
  dayEnd: number;
  /** Only shown in the columns of today. */
  now?: number | undefined;
  /** What is in view at the start. Give the grid a `key`, so that another day starts again. */
  startAt?: number | undefined;
  locale: string;
  selectedIds: string[];
  /** Several at once for cancelled ones that are shown together. */
  onSelect: (ids: string[]) => void;
  className?: string;
}

export function CalendarGrid({
  label,
  columns,
  phoneColumnId,
  dayStart,
  dayEnd,
  now,
  startAt,
  locale,
  selectedIds,
  onSelect,
  className,
}: CalendarGridProps) {
  const { height } = place({ start: dayStart, end: dayEnd }, dayStart);
  const hours = hoursBetween(dayStart, dayEnd);
  const top = (minutes: number) => place({ start: minutes, end: minutes }, dayStart).top;
  const showNow =
    now !== undefined && now >= dayStart && now <= dayEnd && columns.some((c) => c.isToday);
  const onlyOnDesktop = (id: string) =>
    phoneColumnId !== undefined && id !== phoneColumnId && 'max-lg:hidden';

  const scroller = useRef<HTMLDivElement>(null);
  const first = useRef({ startAt, dayStart });
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const { startAt: minute, dayStart: from } = first.current;
    // An hour before, so that what just happened stays in view.
    if (minute !== undefined) {
      element.scrollTop = place({ start: minute - 60, end: minute }, from).top;
    }
    // On phones, today can be out of view.
    const today = element.querySelector<HTMLElement>('[data-today]');
    const times = element.querySelector<HTMLElement>('[data-times]');
    if (today && times) element.scrollLeft = today.offsetLeft - times.offsetWidth - 8;
  }, []);

  return (
    <div
      ref={scroller}
      role="region"
      aria-label={label}
      // Scrolls in both directions, so it has to be reachable with the keyboard.
      tabIndex={0}
      className={cn(
        'relative isolate overflow-auto rounded-panel bg-surface-container-lowest pr-gutter-lg pb-gutter-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
        className,
      )}
    >
      <div
        className={cn(
          'grid min-w-min gap-x-gutter-sm',
          phoneColumnId === undefined
            ? 'grid-cols-(--columns)'
            : 'grid-cols-[5rem_minmax(10.5rem,1fr)] lg:grid-cols-(--columns)',
        )}
        style={
          {
            // A week fits on a normal screen without scrolling sideways.
            '--columns': `5rem repeat(${columns.length}, minmax(${columns[0]?.person ? 10.5 : 8.5}rem, 1fr))`,
          } as CSSProperties
        }
      >
        {/* Names stay at the top, times on the left. */}
        <div data-times className="sticky top-0 left-0 z-40 bg-surface-container-lowest" />
        {columns.map(({ id, name, color, person, isToday }) => (
          <div
            key={id}
            data-today={(!person && isToday) || undefined}
            className={cn(
              'sticky top-0 z-30 bg-surface-container-lowest pt-gutter-lg pb-gutter-xs',
              // Also covers the gap, or what scrolls below would show through.
              'after:absolute after:inset-y-0 after:-right-gutter-sm after:w-gutter-sm after:bg-surface-container-lowest',
              onlyOnDesktop(id),
            )}
          >
            <h3
              aria-current={!person && isToday ? 'date' : undefined}
              className={cn(
                'flex h-full items-center gap-gutter-sm rounded-tile bg-surface-container-low p-gutter-sm text-title-md',
                !person && 'justify-center py-gutter-md tabular-nums',
                !person && isToday && 'bg-primary text-on-primary',
              )}
            >
              {person && (
                <>
                  <Avatar name={name} src={person.photo} size="sm" />
                  <span
                    className={cn('size-2.5 shrink-0 rounded-full', staffClasses[color].dot)}
                    aria-hidden
                  />
                </>
              )}
              <span className="min-w-0 wrap-anywhere">{name}</span>
            </h3>
          </div>
        ))}

        {/* Room for the upper half of the first time. */}
        <div className="col-span-full h-3" />

        <div
          className="sticky left-0 z-20 bg-surface-container-lowest text-label-md text-on-surface-variant tabular-nums"
          style={{ height: height + 12 }}
          aria-hidden
        >
          {hours.map((hour) => (
            <span
              key={hour}
              className={cn(
                'absolute right-2 -translate-y-1/2',
                showNow && Math.abs(hour - now) < 12 && 'invisible',
              )}
              style={{ top: top(hour) }}
            >
              {formatMinutes(hour, locale)}
            </span>
          ))}
          {showNow && (
            <span
              className="absolute right-0 -translate-y-1/2 rounded-full bg-error px-2 py-0.5 text-on-error"
              style={{ top: top(now) }}
            >
              {formatMinutes(now, locale)}
            </span>
          )}
        </div>

        {columns.map((column, index) => (
          <Column
            key={column.id}
            column={column}
            className={onlyOnDesktop(column.id)}
            isLast={index === columns.length - 1}
            // The dot is where the line starts.
            isFirstToday={index === columns.findIndex((c) => c.isToday)}
            {...{ dayStart, height, hours, locale, selectedIds, onSelect }}
            now={showNow && column.isToday ? now : undefined}
          />
        ))}
      </div>
    </div>
  );
}

interface ColumnProps {
  column: CalendarColumn;
  className: string | false;
  isLast: boolean;
  isFirstToday: boolean;
  dayStart: number;
  height: number;
  hours: number[];
  now: number | undefined;
  locale: string;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
}

function Column({
  column,
  className,
  isLast,
  isFirstToday,
  dayStart,
  height,
  hours,
  now,
  locale,
  selectedIds,
  onSelect,
}: ColumnProps) {
  const { blocks, cancelled } = arrangeColumn(
    column.appointments.map((appointment) => ({
      ...appointment,
      isCancelled: appointment.status === 'cancelled',
      isNoShow: appointment.status === 'no_show',
    })),
    column.timeOff,
  );
  const top = (minutes: number) => place({ start: minutes, end: minutes }, dayStart).top;
  // Lines also cover the gap to the next column.
  const line = cn('pointer-events-none absolute left-0', isLast ? 'right-0' : '-right-gutter-sm');

  return (
    <div
      role="group"
      aria-label={column.name}
      className={cn('relative', className)}
      style={{ height }}
    >
      {hours.map((hour) => (
        <div
          key={hour}
          className={cn(line, 'h-px bg-surface-container-high')}
          style={{ top: top(hour) }}
        />
      ))}

      {column.timeOff?.map((span) => (
        <div
          key={span.start}
          className="absolute inset-x-0 overflow-hidden rounded-tile bg-surface-container p-gutter-md text-on-surface-variant"
          style={{ top: top(span.start), height: blockHeight(span.end - span.start) }}
        >
          <p className="flex items-center gap-1.5 text-body-strong">
            <CalendarOffIcon className="size-4.5 shrink-0" aria-hidden />
            {span.title ?? 'Time off'}
          </p>
          <p className="text-label-md tabular-nums">
            {span.time ?? formatRange(span.start, span.end, locale)}
          </p>
        </div>
      ))}

      {blocks.map(({ entry, isNarrow }) => (
        <div
          key={entry.id}
          className={cn('absolute left-0 z-10', isNarrow ? 'right-[calc(20%+0.25rem)]' : 'right-0')}
          style={{ top: top(entry.start - (entry.bufferBeforeMinutes ?? 0)) }}
        >
          <AppointmentBlock
            time={entry.time ?? formatRange(entry.start, entry.end, locale)}
            customer={entry.customer}
            service={entry.service}
            // Cancelled ones are drawn below.
            status={entry.status === 'cancelled' ? 'confirmed' : entry.status}
            statusLabel={entry.statusLabel}
            color={column.color}
            minutes={entry.end - entry.start}
            bufferBeforeMinutes={entry.bufferBeforeMinutes}
            bufferMinutes={entry.bufferMinutes}
            isSelected={selectedIds.includes(entry.id)}
            onSelect={() => onSelect([entry.id])}
          />
        </div>
      ))}

      {cancelled.map(({ start, end, entries, isNarrow }) => (
        <div
          key={start}
          className={cn('absolute right-0 z-10', isNarrow ? 'w-1/5' : 'w-3/4')}
          style={{ top: top(start) }}
        >
          <CancelledBlock
            time={(entries.length === 1 && entries[0]?.time) || formatRange(start, end, locale)}
            minutes={end - start}
            isNarrow={isNarrow}
            entries={entries.map((entry) => ({
              time: entry.time ?? formatRange(entry.start, entry.end, locale),
              status: entry.status,
              customer: entry.customer,
              service: entry.service,
            }))}
            isSelected={entries.some(({ id }) => selectedIds.includes(id))}
            onSelect={() => onSelect(entries.map(({ id }) => id))}
          />
        </div>
      ))}

      {now !== undefined && (
        <Fragment>
          <div
            data-testid="now-line"
            className={cn(line, 'z-10 h-0.5 -translate-y-1/2 bg-error')}
            style={{ top: top(now) }}
          />
          {isFirstToday && (
            <div
              className="pointer-events-none absolute left-0 z-10 size-2.5 -translate-1/2 rounded-full bg-error"
              style={{ top: top(now) }}
            />
          )}
        </Fragment>
      )}
    </div>
  );
}
