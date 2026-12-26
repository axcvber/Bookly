'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { weekdays, type WeeklyShift } from '@bookly/shared';
import {
  findProblem,
  toDayHours,
  toShifts,
  totalOf,
  windowOf,
  type DayHours,
} from '@/components/schedule/day-hours';
import { DayRow, DayRowScale } from '@/components/schedule/day-row';
import { Panel } from '@/components/ui/panel';
import { SaveBar } from '@/components/ui/save-bar';
import { formatDuration } from '@/lib/format';
import { saveHours } from '../../_lib/schedule-actions';
import { useOverlapCheck } from '../../_components/use-overlap-check';
import { dayNames } from '../../_lib/day-names';

interface WeeklyHoursProps {
  businessId: string;
  staffId: string;
  hours: WeeklyShift[];
  /** The rest of the page, so that the save bar stays visible next to it. */
  children: ReactNode;
}

const toWeek = (hours: WeeklyShift[]) =>
  weekdays.map((weekday) => toDayHours(hours.filter((shift) => shift.weekday === weekday)));

/** What was typed on a free day does not count. */
const asText = (week: DayHours[]) => JSON.stringify(week.map((day) => day.isOpen && day));

export function WeeklyHours({ businessId, staffId, hours, children }: WeeklyHoursProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [week, setWeek] = useState(() => toWeek(hours));
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState('');
  const [isPending, startTransition] = useTransition();
  const { dialog, check } = useOverlapCheck();

  const hasChanges = asText(week) !== asText(toWeek(hours));
  const isWrong = week.some(findProblem);
  const shifts = week.flatMap((day) => (findProblem(day) ? [] : toShifts(day)));
  const window = windowOf(shifts);

  useEffect(() => {
    if (!hasChanges) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [hasChanges]);

  const change = (index: number, day: DayHours) => {
    setMessage('');
    setWeek(week.map((before, other) => (other === index ? day : before)));
  };
  const discard = () => {
    setWeek(toWeek(hours));
    setError(undefined);
    // The button is about to disappear.
    heading.current?.focus();
  };
  const save = () =>
    startTransition(async () => {
      const next = weekdays.flatMap((weekday, index) =>
        toShifts(week[index] ?? toDayHours([])).map((shift) => ({ weekday, ...shift })),
      );
      const { error: problem, overlaps } = await check((acceptedKey) =>
        saveHours(businessId, staffId, next, acceptedKey),
      );
      setError(problem);
      if (problem ?? overlaps) return;
      setMessage('Weekly hours saved');
      heading.current?.focus();
    });

  return (
    // The bar must not cover what has the focus.
    <div className="flex flex-col gap-gutter-lg **:scroll-mb-32">
      <p role="status" className="sr-only">
        {message}
      </p>
      <Panel
        title="Weekly hours"
        titleRef={heading}
        actions={
          <p className="text-label-md text-on-surface-variant tabular-nums">
            {formatDuration(totalOf(shifts))} a week
          </p>
        }
      >
        <div className="flex flex-col gap-gutter-sm">
          <DayRowScale window={window} />
          <ul className="flex flex-col gap-gutter-sm">
            {week.map((day, index) => (
              <DayRow
                key={dayNames[index]}
                name={dayNames[index] ?? ''}
                day={day}
                onChange={(next) => change(index, next)}
                window={window}
              />
            ))}
          </ul>
        </div>
      </Panel>
      {children}
      {hasChanges && (
        <SaveBar isDisabled={isWrong} {...{ isPending, error }} onSave={save} onDiscard={discard} />
      )}
      {dialog}
    </div>
  );
}
