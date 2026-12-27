'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import type { WeeklyShift } from '@bookly/shared';
import {
  findProblem,
  toShifts,
  totalOf,
  toWeek,
  toWeeklyShifts,
  type DayHours,
} from '@/components/schedule/day-hours';
import { WeekRows } from '@/components/schedule/week-rows';
import { Panel } from '@/components/ui/panel';
import { SaveBar } from '@/components/ui/save-bar';
import { formatDuration } from '@/lib/format';
import { saveHours } from '@/lib/schedules/save-hours';
import { useOverlapCheck } from '@/components/schedule/use-overlap-check';

interface WeeklyHoursProps {
  businessId: string;
  staffId: string;
  hours: WeeklyShift[];
  /** The rest of the page, so that the save bar stays visible next to it. */
  children: ReactNode;
}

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

  useEffect(() => {
    if (!hasChanges) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [hasChanges]);

  const change = (next: DayHours[]) => {
    setMessage('');
    setWeek(next);
  };
  const discard = () => {
    setWeek(toWeek(hours));
    setError(undefined);
    // The button is about to disappear.
    heading.current?.focus();
  };
  const save = () =>
    startTransition(async () => {
      const next = toWeeklyShifts(week);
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
        <WeekRows week={week} onChange={change} />
      </Panel>
      {children}
      {hasChanges && (
        <SaveBar isDisabled={isWrong} {...{ isPending, error }} onSave={save} onDiscard={discard} />
      )}
      {dialog}
    </div>
  );
}
