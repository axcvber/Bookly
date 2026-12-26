'use client';

import { useEffect, useRef } from 'react';
import { addDays } from '@bookly/shared';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { ChoiceGroup } from '@/components/booking/choice-group';
import { DayOption } from '@/components/booking/day-option';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { cn, focusRing } from '@/lib/cn';

interface DaySelectorProps {
  /** The Monday of the week that is shown, such as 2026-12-28 */
  week: string;
  onWeekChange: (monday: string) => void;
  day: string | null;
  onDayChange: (date: string) => void;
  /** Opens the week of this date, too. */
  onPick: (date: string) => void;
  /** Where the business is */
  today: string;
  /** The last date that can be booked */
  lastDay: string;
  /** The dates with free times, or undefined while they are loading */
  freeDays: string[] | undefined;
}

const LOCALE = 'en-GB';
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: 'UTC' }).format(new Date(date));

/** A week of days. Those without free times cannot be chosen. */
export function DaySelector(props: DaySelectorProps) {
  const { week, onWeekChange, day, onDayChange, onPick, today, lastDay, freeDays } = props;
  const days = [0, 1, 2, 3, 4, 5, 6].map((offset) => addDays(week, offset));
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // On a phone the chosen day can be out of view. Only moves the days, never the page.
    const tile = scroller.current?.querySelector<HTMLElement>('label:has(:checked)');
    const strip = tile?.parentElement;
    if (tile && strip)
      strip.scrollLeft = tile.offsetLeft - (strip.clientWidth - tile.clientWidth) / 2;
  }, [day, week]);

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex items-center gap-gutter-sm">
        <p className="min-w-0 flex-1 text-body-strong">
          {format(week, { month: 'long', year: 'numeric' })}
        </p>
        <Button
          variant="surface"
          size="icon"
          aria-label="Previous week"
          disabled={week <= today}
          onClick={() => onWeekChange(addDays(week, -7))}
        >
          <ChevronLeftIcon aria-hidden />
        </Button>
        <Button
          variant="surface"
          size="icon"
          aria-label="Next week"
          disabled={addDays(week, 7) > lastDay}
          onClick={() => onWeekChange(addDays(week, 7))}
        >
          <ChevronRightIcon aria-hidden />
        </Button>
        <DatePicker
          value={day ?? ''}
          onChange={onPick}
          today={today}
          min={today}
          max={lastDay}
          label="Pick a date"
          buttonLabel="Pick a date"
        />
      </div>
      <div ref={scroller}>
        <ChoiceGroup
          label="Day"
          value={day}
          onValueChange={onDayChange}
          // Room for the focus ring, which the scroll area would cut off.
          className={cn(
            'relative -m-1 flex gap-gutter-sm overflow-x-auto rounded-tile p-1 *:flex-1',
            focusRing,
          )}
          tabIndex={freeDays?.length === 0 ? 0 : undefined}
        >
          {days.map((date) => (
            <DayOption
              key={date}
              value={date}
              weekday={format(date, { weekday: 'short' })}
              day={String(Number(date.slice(8)))}
              label={format(date, { weekday: 'long', day: 'numeric', month: 'long' })}
              disabled={
                date < today ||
                date > lastDay ||
                (freeDays !== undefined && !freeDays.includes(date))
              }
            />
          ))}
        </ChoiceGroup>
      </div>
    </div>
  );
}
