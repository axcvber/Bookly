'use client';

import { Fragment } from 'react';
import { CalendarOffIcon } from 'lucide-react';
import {
  AppointmentBlock,
  CancelledBlock,
  type AppointmentStatus,
} from '@/components/calendar/appointment-block';
import { staffClasses, staffColor } from '@/components/calendar/staff-colors';
import { Avatar } from '@/components/ui/avatar';
import {
  arrangeColumn,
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
  bufferMinutes?: number;
}

export interface CalendarStaff {
  id: string;
  name: string;
  photo?: string;
  appointments: CalendarAppointment[];
  timeOff?: TimeSpan[];
}

interface CalendarGridProps {
  /** For example "Tuesday 22 December" */
  label: string;
  staff: CalendarStaff[];
  dayStart: number;
  dayEnd: number;
  /** Leave it out on other days than today. */
  now?: number;
  locale: string;
  selectedId?: string | null;
  onSelect: (id: string) => void;
  className?: string;
}

export function CalendarGrid({
  label,
  staff,
  dayStart,
  dayEnd,
  now,
  locale,
  selectedId,
  onSelect,
  className,
}: CalendarGridProps) {
  const { height } = place({ start: dayStart, end: dayEnd }, dayStart);
  const hours = hoursBetween(dayStart, dayEnd);
  const top = (minutes: number) => place({ start: minutes, end: minutes }, dayStart).top;
  const showNow = now !== undefined && now >= dayStart && now <= dayEnd;

  return (
    <div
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
        className="grid gap-x-gutter-sm"
        style={{
          gridTemplateColumns: `5rem repeat(${staff.length}, minmax(10.5rem, 1fr))`,
          minWidth: 'min-content',
        }}
      >
        {/* Names stay at the top, times on the left. */}
        <div className="sticky top-0 left-0 z-40 bg-surface-container-lowest" />
        {staff.map(({ id, name, photo }, index) => (
          <div
            key={id}
            className="sticky top-0 z-30 bg-surface-container-lowest pt-gutter-lg pb-gutter-xs"
          >
            <h3 className="flex h-full items-center gap-gutter-sm rounded-tile bg-surface-container-low p-gutter-sm text-title-md">
              <Avatar name={name} src={photo} size="sm" />
              <span
                className={cn(
                  'size-2.5 shrink-0 rounded-full',
                  staffClasses[staffColor(index)].dot,
                )}
                aria-hidden
              />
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

        {staff.map((member, index) => (
          <Column
            key={member.id}
            member={member}
            index={index}
            isLast={index === staff.length - 1}
            {...{ dayStart, height, hours, locale, selectedId, onSelect }}
            now={showNow ? now : undefined}
          />
        ))}
      </div>
    </div>
  );
}

interface ColumnProps {
  member: CalendarStaff;
  index: number;
  isLast: boolean;
  dayStart: number;
  height: number;
  hours: number[];
  now: number | undefined;
  locale: string;
  selectedId: string | null | undefined;
  onSelect: (id: string) => void;
}

function Column({
  member,
  index,
  isLast,
  dayStart,
  height,
  hours,
  now,
  locale,
  selectedId,
  onSelect,
}: ColumnProps) {
  const { blocks, cancelled } = arrangeColumn(
    member.appointments.map((appointment) => ({
      ...appointment,
      isCancelled: appointment.status === 'cancelled',
    })),
    member.timeOff,
  );
  // Lines also cover the gap to the next column.
  const line = cn('pointer-events-none absolute left-0', isLast ? 'right-0' : '-right-gutter-sm');

  return (
    <div role="group" aria-label={member.name} className="relative" style={{ height }}>
      {hours.map((hour) => (
        <div
          key={hour}
          className={cn(line, 'h-px bg-surface-container-high')}
          style={{ top: place({ start: hour, end: hour }, dayStart).top }}
        />
      ))}

      {member.timeOff?.map((span) => (
        <div
          key={span.start}
          className="absolute inset-x-0 overflow-hidden rounded-tile bg-surface-container p-gutter-md text-on-surface-variant"
          style={place(span, dayStart)}
        >
          <p className="flex items-center gap-1.5 text-body-strong">
            <CalendarOffIcon className="size-4.5 shrink-0" aria-hidden />
            Time off
          </p>
          <p className="text-label-md tabular-nums">{formatRange(span.start, span.end, locale)}</p>
        </div>
      ))}

      {blocks.map(({ entry, isNarrow }) => (
        <div
          key={entry.id}
          className={cn('absolute left-0 z-10', isNarrow ? 'right-[calc(20%+0.25rem)]' : 'right-0')}
          style={{ top: place(entry, dayStart).top }}
        >
          <AppointmentBlock
            time={formatRange(entry.start, entry.end, locale)}
            customer={entry.customer}
            service={entry.service}
            // Cancelled ones are drawn below.
            status={entry.status === 'cancelled' ? 'confirmed' : entry.status}
            statusLabel={entry.statusLabel}
            color={staffColor(index)}
            minutes={entry.end - entry.start}
            bufferMinutes={entry.bufferMinutes}
            isSelected={entry.id === selectedId}
            onSelect={() => onSelect(entry.id)}
          />
        </div>
      ))}

      {cancelled.map(({ start, end, entries, isNarrow }) => (
        <div
          key={start}
          className={cn('absolute right-0 z-10', isNarrow ? 'w-1/5' : 'w-3/4')}
          style={{ top: place({ start, end }, dayStart).top }}
        >
          <CancelledBlock
            time={formatRange(start, end, locale)}
            minutes={end - start}
            isNarrow={isNarrow}
            entries={entries.map((entry) => ({
              time: formatRange(entry.start, entry.end, locale),
              customer: entry.customer,
              service: entry.service,
            }))}
            onSelect={() => onSelect(entries[0]?.id ?? '')}
          />
        </div>
      ))}

      {now !== undefined && (
        <Fragment>
          <div
            data-testid="now-line"
            className={cn(line, 'z-10 h-0.5 -translate-y-1/2 bg-error')}
            style={{ top: place({ start: now, end: now }, dayStart).top }}
          />
          {index === 0 && (
            <div
              className="pointer-events-none absolute left-0 z-10 size-2.5 -translate-1/2 rounded-full bg-error"
              style={{ top: place({ start: now, end: now }, dayStart).top }}
            />
          )}
        </Fragment>
      )}
    </div>
  );
}
