'use client';

import { addDays } from '@bookly/shared';
import { CalendarPlusIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { formatDay, formatDays } from '@/lib/format';
import { rangeOf, type CalendarPlace } from '@/lib/calendar/place';

interface ToolbarProps {
  place: CalendarPlace;
  onChange: (place: CalendarPlace) => void;
  today: string;
  staff: { id: string; name: string }[];
  /** Missing when there is nothing to book. */
  onAdd?: (() => void) | undefined;
}

/** The dates that are shown, for people and as the name of the grid. */
export function titleOf(place: CalendarPlace, today: string): string {
  const { from, to } = rangeOf(place);
  return place.view === 'week'
    ? formatDays(from, to, today, 'en-GB')
    : formatDay(from, today, 'en-GB');
}

export function Toolbar({ place, onChange, today, staff, onAdd }: ToolbarProps) {
  const { view, date, staffId } = place;
  const move = (steps: number) =>
    onChange({ ...place, date: addDays(date, steps * (view === 'week' ? 7 : 1)) });
  return (
    // On a phone there are rows for the date, the views, the person and the button.
    <div className="flex flex-wrap items-center gap-gutter-sm rounded-panel bg-surface-container-lowest p-gutter-md lg:p-gutter-lg">
      <h1 className="sr-only">Calendar</h1>
      <div className="flex items-center gap-gutter-sm max-sm:w-full">
        <Button
          variant="neutral"
          size="icon"
          aria-label={`Previous ${view}`}
          onClick={() => move(-1)}
        >
          <ChevronLeftIcon aria-hidden />
        </Button>
        <Button variant="neutral" size="icon" aria-label={`Next ${view}`} onClick={() => move(1)}>
          <ChevronRightIcon aria-hidden />
        </Button>
        <h2
          aria-live="polite"
          className="min-w-0 px-gutter-xs text-title-md tabular-nums sm:text-headline-lg"
        >
          {titleOf(place, today)}
        </h2>
      </div>
      <Button
        variant="neutral"
        className="max-sm:px-gutter-lg"
        onClick={() => onChange({ ...place, date: today })}
      >
        Today
      </Button>
      <DatePicker
        value={date}
        onChange={(next) => onChange({ ...place, date: next })}
        today={today}
        label="Go to a date"
        buttonLabel="Go to a date"
        buttonVariant="neutral"
      />
      {staff.length > 1 && (
        <div
          className={cn(
            'w-52 max-sm:order-1 max-sm:w-full sm:ml-auto',
            // On a wide screen, the day shows everyone.
            view === 'day' && 'lg:hidden',
          )}
        >
          <Select
            aria-label="Staff member"
            value={staffId ?? staff[0]?.id}
            onChange={(event) => onChange({ ...place, staffId: event.target.value })}
          >
            {staff.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div
        className={cn(
          'max-sm:ml-auto',
          staff.length > 1 ? view === 'day' && 'lg:ml-auto' : 'sm:ml-auto',
        )}
      >
        <SegmentedControl
          label="View"
          value={view}
          onValueChange={(next) => onChange({ ...place, view: next === 'week' ? 'week' : 'day' })}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
          ]}
        />
      </div>
      {onAdd && (
        <Button className="max-sm:order-1 max-sm:w-full" onClick={onAdd}>
          <CalendarPlusIcon aria-hidden />
          New appointment
        </Button>
      )}
    </div>
  );
}
