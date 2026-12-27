import { weekdays, type WeeklyShift } from '@bookly/shared';
import { PageHeading } from '@/components/dashboard/page-heading';
import { totalOf, windowOf } from '@/components/schedule/day-hours';
import { DayTimeline, HourScale } from '@/components/schedule/day-timeline';
import { Panel } from '@/components/ui/panel';
import { cn } from '@/lib/cn';
import { formatDuration, formatRange } from '@/lib/format';
import { dayNames } from '@/components/schedule/day-names';
import type { Schedule } from '../_lib/types';
import { Overrides } from './overrides';
import { TimeOff } from './time-off';

/** Day, hours and timeline. */
const columns = 'grid gap-x-gutter-lg sm:grid-cols-[7rem_13rem_1fr]';

interface OwnScheduleProps {
  businessId: string;
  staffId: string;
  name: string;
  schedule: Schedule;
}

/** For people with the role staff: everything to read, and time off to ask for. */
export function OwnSchedule({ businessId, staffId, name, schedule }: OwnScheduleProps) {
  const { today, hours, overrides, timeOff, holidays } = schedule;
  const owner = { businessId, staffId, today };
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeading>Schedule of {name}</PageHeading>
      <Panel
        title="Weekly hours"
        actions={
          <p className="text-label-md text-on-surface-variant">
            {formatDuration(totalOf(hours))} a week
          </p>
        }
      >
        <div className="flex flex-col gap-gutter-sm">
          <div className={cn('px-gutter-lg', columns)}>
            <div className="sm:col-start-3">
              <HourScale window={windowOf(hours)} />
            </div>
          </div>
          <ul className="flex flex-col gap-gutter-sm">
            {weekdays.map((weekday, index) => (
              <Day
                key={weekday}
                name={dayNames[index] ?? ''}
                shifts={hours.filter((shift) => shift.weekday === weekday)}
                week={hours}
              />
            ))}
          </ul>
        </div>
      </Panel>
      <div className="grid items-start gap-gutter-lg xl:grid-cols-2">
        <Overrides {...owner} items={overrides} canEdit={false} />
        <TimeOff {...owner} items={timeOff} kind="own" />
      </div>
      <TimeOff {...owner} staffId={null} items={holidays} kind="holidays-to-read" />
    </div>
  );
}

function Day({ name, shifts, week }: { name: string; shifts: WeeklyShift[]; week: WeeklyShift[] }) {
  return (
    <li
      className={cn(
        'items-center gap-y-gutter-sm rounded-tile bg-surface-container-low p-gutter-lg',
        columns,
      )}
    >
      <p className="text-body-strong">{name}</p>
      <p className="text-label-md text-on-surface-variant tabular-nums">
        {shifts.map(({ startMin, endMin }) => formatRange(startMin, endMin, 'en-GB')).join(', ') ||
          'Not working'}
      </p>
      <DayTimeline shifts={shifts} window={windowOf(week)} />
    </li>
  );
}
