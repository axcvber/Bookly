import { useId } from 'react';
import type { Shift } from '@bookly/shared';
import { FieldError } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/cn';
import { DayBreaks } from './day-breaks';
import { findProblem, toMinutes, toShifts, type DayHours } from './day-hours';
import { DayTimeline, HourScale } from './day-timeline';
import { TimeRange } from './time-range';

/** Day, hours, timeline and the button for breaks. */
const columns = 'xl:grid xl:grid-cols-[9.5rem_13rem_1fr_9rem] xl:gap-x-gutter-lg';

/** The hours above the rows. */
export function DayRowScale({ window }: { window: Shift }) {
  return (
    <div className={cn('px-gutter-md', columns)}>
      <div className="xl:col-start-3">
        <HourScale window={window} />
      </div>
    </div>
  );
}

interface DayRowProps {
  /** Such as "Monday" */
  name: string;
  day: DayHours;
  onChange: (day: DayHours) => void;
  /** From where to where the timeline goes. */
  window: Shift;
}

/** One day of the weekly hours, to edit. Goes into a `ul`. */
export function DayRow({ name, day, onChange, window }: DayRowProps) {
  const id = useId();
  const problem = findProblem(day);
  return (
    <li
      className={cn(
        'flex flex-col gap-gutter-sm rounded-tile p-gutter-md',
        problem ? 'bg-error-container/40' : 'bg-surface-container-low',
      )}
    >
      <div className={cn('flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-md', columns)}>
        <div className="flex min-h-11 items-center gap-gutter-md max-xl:w-36">
          <Switch
            id={id}
            aria-label={`Works on ${name}`}
            checked={day.isOpen}
            onCheckedChange={(isOpen) => onChange({ ...day, isOpen })}
          />
          <label
            htmlFor={id}
            className={cn('text-body-strong', !day.isOpen && 'text-on-surface-variant')}
          >
            {name}
          </label>
        </div>
        {day.isOpen ? (
          <TimeRange
            label={name}
            start={day.start}
            end={day.end}
            onChange={(span) => onChange({ ...day, ...span })}
            isWrong={problem?.at === 'day'}
            describedBy={`${id}-problem`}
            className="bg-surface-container-lowest"
          />
        ) : (
          <p className="text-label-md text-on-surface-variant">Not working</p>
        )}
        <div className="max-xl:w-full">
          <DayTimeline
            shifts={problem ? wholeDay(day) : toShifts(day)}
            window={window}
            isWrong={Boolean(problem)}
          />
        </div>
        {day.isOpen && (
          <DayBreaks
            {...{ day, onChange }}
            when={`on ${name}`}
            wrongIndex={typeof problem?.at === 'number' ? problem.at : undefined}
            describedBy={`${id}-problem`}
            // The label under the name of the day, the list under its hours.
            className="max-xl:w-full xl:col-span-full xl:mt-gutter-md xl:grid xl:grid-cols-subgrid"
            labelClassName="h-11 items-center pl-15 text-body-strong xl:flex"
            fieldClassName="bg-surface-container-lowest"
          />
        )}
      </div>
      {problem && <FieldError id={`${id}-problem`}>{problem.message}</FieldError>}
    </li>
  );
}

/** Without breaks, because one of the times is wrong. */
function wholeDay({ start, end }: DayHours): Shift[] {
  const [startMin, endMin] = [toMinutes(start, 'start'), toMinutes(end, 'end')];
  return startMin === null || endMin === null || endMin <= startMin ? [] : [{ startMin, endMin }];
}
