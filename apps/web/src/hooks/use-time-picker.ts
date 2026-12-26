import { useState } from 'react';
import { groupByDate, mondayOf, nearestTimes } from '@/lib/booking/times';
import { useTimes, type TimesSource } from '@/hooks/use-times';

interface TimePickerOptions {
  source: TimesSource;
  /** Where the business is */
  timezone: string;
  today: string;
  /** What was chosen, in UTC */
  startsAt: string | null;
  onChange: (startsAt: string | null) => void;
  /** The time that someone else just got */
  taken: string | undefined;
  /** Opens the week of this moment, if nothing was chosen or taken. */
  near?: string;
}

export const dayOf = (time: string, timeZone: string) =>
  [...groupByDate([time], timeZone).keys()][0] ?? '';

/** Which week and day `TimePicker` shows, with their free times. */
export function useTimePicker(options: TimePickerOptions) {
  const { source, timezone, today, onChange, taken, near } = options;
  // Until someone looks at another week, it is the first one with free times. After the
  // form, it is the one from before.
  const [start] = useState(options.startsAt ?? taken);
  const startDay = start ? dayOf(start, timezone) : null;
  const firstDay = startDay ?? (near ? dayOf(near, timezone) : null);
  const [week, setWeek] = useState(firstDay && mondayOf(firstDay));
  const [day, setDay] = useState(startDay);
  const first = useTimes(source, mondayOf(today));
  const nextDate = first.data?.nextDate;
  const shownWeek = week ?? mondayOf(nextDate ?? today);
  const times = useTimes(source, shownWeek);

  // The last times stay until the new ones are there, so that nothing jumps.
  const isOld = times.isPlaceholderData || (week === null && first.isPlaceholderData);
  const byDate = times.data && groupByDate(times.data.times, timezone);
  const chosenDay = options.startsAt ? dayOf(options.startsAt, timezone) : day;
  const loadedDays = byDate && [...byDate.keys()];
  const isOtherWeek = isOld && !loadedDays?.some((date) => mondayOf(date) === shownWeek);
  const freeDays = isOtherWeek ? undefined : loadedDays;
  const shownDay =
    chosenDay && mondayOf(chosenDay) === shownWeek ? chosenDay : (freeDays?.[0] ?? null);
  const dayTimes =
    (shownDay && byDate?.get(shownDay)) ||
    (isOld && loadedDays && byDate.get(loadedDays[0] ?? '')) ||
    [];
  // It can be gone after the times were loaded again.
  const isGone = Boolean(
    options.startsAt && times.data && !isOld && !times.data.times.includes(options.startsAt),
  );

  return {
    ...{ times, isOld, isGone, shownWeek, shownDay, freeDays, dayTimes },
    /** What was chosen, unless it is gone by now */
    startsAt: isGone ? null : options.startsAt,
    /** Free times around the one that was taken */
    nearest: taken && times.data && !times.isFetching ? nearestTimes(times.data.times, taken) : [],
    choose(time: string) {
      onChange(time);
      setWeek(mondayOf(dayOf(time, timezone)));
    },
    show(next: { week: string; day: string | null }) {
      setWeek(next.week);
      setDay(next.day);
      if (options.startsAt) onChange(null);
    },
    /** Goes to the first free times again, for example of another service. */
    startOver() {
      setWeek(null);
      setDay(null);
    },
  };
}

export type TimePickerState = ReturnType<typeof useTimePicker>;
