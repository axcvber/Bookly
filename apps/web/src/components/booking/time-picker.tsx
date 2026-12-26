'use client';

import { CalendarXIcon } from 'lucide-react';
import { ChoiceGroup } from '@/components/booking/choice-group';
import { DaySelector } from '@/components/booking/day-selector';
import { timeGrid, TimeTile } from '@/components/booking/time-tile';
import { TimeZoneNote } from '@/components/booking/time-zone-note';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { dayOf, type TimePickerState } from '@/hooks/use-time-picker';
import { mondayOf, partsOfDay } from '@/lib/booking/times';
import { cn } from '@/lib/cn';
import { formatDay, formatTime } from '@/lib/format';

const LOCALE = 'en-GB';

interface Place {
  name: string;
  timezone: string;
  /** The dates that can be booked, where the business is */
  today: string;
  lastDay: string;
}

/** A week, its days and the free times of one of them. */
export function TimePicker({ business, picker }: { business: Place; picker: TimePickerState }) {
  const { name, timezone, today, lastDay } = business;
  const { times, isOld, isGone, shownWeek, shownDay, freeDays, dayTimes, startsAt } = picker;
  const { choose, show } = picker;
  return (
    <>
      <DaySelector
        {...{ today, freeDays }}
        week={shownWeek}
        lastDay={lastDay}
        day={shownDay}
        onWeekChange={(monday) => show({ week: monday, day: null })}
        onDayChange={(date) => show({ week: shownWeek, day: date })}
        onPick={(date) => show({ week: mondayOf(date), day: date })}
      />
      <TimeZoneNote timeZone={timezone} name={name} moment={`${shownDay ?? shownWeek}T12:00:00Z`} />
      <p role="status" className="sr-only">
        {announce({
          isPending: times.isPending || isOld,
          isGone,
          count: dayTimes.length,
          shownDay,
          today,
        })}
      </p>
      {times.isError ? (
        <Notice
          tone="error"
          title="The free times could not be loaded"
          action={
            <Button variant="surface" onClick={() => void times.refetch()}>
              Try again
            </Button>
          }
        />
      ) : times.isPending || (isOld && dayTimes.length === 0) ? (
        <div className={timeGrid} data-testid="loading-times">
          {[1, 2, 3, 4, 5, 6].map((item) => (
            <Skeleton key={item} className="h-control-height" />
          ))}
        </div>
      ) : dayTimes.length > 0 ? (
        <ChoiceGroup
          label="Time"
          value={startsAt}
          onValueChange={choose}
          isInert={isOld}
          // Later than most answers, so that it does not flicker.
          className={cn(
            'flex flex-col gap-gutter-lg transition-opacity duration-150',
            isOld && 'opacity-50 delay-200',
          )}
        >
          {partsOfDay(dayTimes, timezone).map((part) => (
            <div key={part.name} className="flex flex-col gap-gutter-sm">
              <p className="text-label-md text-on-surface-variant">{part.name}</p>
              <div className={timeGrid}>
                {part.times.map((time) => (
                  <TimeTile
                    key={time}
                    value={time}
                    time={formatTime(new Date(time), timezone, LOCALE)}
                  />
                ))}
              </div>
            </div>
          ))}
        </ChoiceGroup>
      ) : (
        <NoTimes
          day={freeDays?.length ? shownDay : null}
          {...{ today }}
          nextDate={times.data.nextDate}
          onNext={(date) => show({ week: mondayOf(date), day: date })}
        />
      )}
    </>
  );
}

interface Loaded {
  isPending: boolean;
  isGone: boolean;
  count: number;
  shownDay: string | null;
  today: string;
}

function announce({ isPending, isGone, count, shownDay, today }: Loaded): string {
  if (isPending) return 'Loading free times';
  if (isGone) return 'The time you chose is no longer free';
  if (!shownDay || count === 0) return 'No free times';
  return `${count} free ${count === 1 ? 'time' : 'times'} on ${formatDay(shownDay, today, LOCALE)}`;
}

interface NoTimesProps {
  /** Null when the whole week has none */
  day: string | null;
  today: string;
  nextDate: string | null;
  onNext: (date: string) => void;
}

function NoTimes({ day, today, nextDate, onNext }: NoTimesProps) {
  const title = day
    ? `No free times on ${formatDay(day, today, LOCALE)}`
    : 'No free times this week';
  return (
    <EmptyState
      icon={CalendarXIcon}
      title={title}
      action={
        nextDate && (
          <Button variant="secondary" onClick={() => onNext(nextDate)}>
            Go to {formatDay(nextDate, today, LOCALE)}
          </Button>
        )
      }
    >
      {day
        ? 'Choose another day of this week.'
        : nextDate
          ? 'This is the next day with free times.'
          : 'There are no free times later either. Please contact the business.'}
    </EmptyState>
  );
}

interface TakenNoticeProps {
  /** The time that someone else just got */
  taken: string;
  business: Place;
  picker: TimePickerState;
}

/** Offers the free times around the one that was taken. */
export function TakenNotice({ taken, business, picker }: TakenNoticeProps) {
  const { nearest, choose } = picker;
  return (
    <Notice
      tone="error"
      title="This time was just taken"
      action={
        nearest.length > 0 && (
          <div className="flex flex-wrap gap-gutter-sm">
            {nearest.map((time) => (
              <Button key={time} variant="surface" onClick={() => choose(time)}>
                {describe(time, taken, business)}
              </Button>
            ))}
          </div>
        )
      }
    >
      {nearest.length > 0
        ? 'These free times are the closest. You can also choose another one below.'
        : 'Choose another one below.'}
    </Notice>
  );
}

/** Only the time, and also the day if it is another one than the one that was wanted. */
function describe(time: string, wanted: string, { timezone, today }: Place): string {
  const clock = formatTime(new Date(time), timezone, LOCALE);
  const day = dayOf(time, timezone);
  return day === dayOf(wanted, timezone) ? clock : `${formatDay(day, today, LOCALE)}, ${clock}`;
}
