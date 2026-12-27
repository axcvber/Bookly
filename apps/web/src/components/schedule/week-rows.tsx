import { dayNames } from './day-names';
import { findProblem, toShifts, windowOf, type DayHours } from './day-hours';
import { DayRow, DayRowScale } from './day-row';

/** The hours of a whole week, to edit. */
export function WeekRows(props: { week: DayHours[]; onChange: (week: DayHours[]) => void }) {
  const { week, onChange } = props;
  const window = windowOf(week.flatMap((day) => (findProblem(day) ? [] : toShifts(day))));
  return (
    <div className="flex flex-col gap-gutter-sm">
      <DayRowScale window={window} />
      <ul className="flex flex-col gap-gutter-sm">
        {week.map((day, index) => (
          <DayRow
            key={dayNames[index]}
            name={dayNames[index] ?? ''}
            day={day}
            onChange={(next) =>
              onChange(week.map((before, other) => (other === index ? next : before)))
            }
            window={window}
          />
        ))}
      </ul>
    </div>
  );
}
