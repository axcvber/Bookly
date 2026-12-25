import { TimeInput } from '@/components/ui/time-input';
import { cn } from '@/lib/cn';
import type { TimeSpan } from './day-hours';

interface TimeRangeProps extends TimeSpan {
  /** Such as "Monday" or "Break 1 on Monday". Screen readers read it with each field. */
  label: string;
  onChange: (span: TimeSpan) => void;
  isWrong?: boolean;
  /** The ID of the text that says what is wrong. */
  describedBy?: string | undefined;
  /** On a grey row the fields are white. */
  className?: string;
}

/** From and to, on one line. */
export function TimeRange(props: TimeRangeProps) {
  const { label, start, end, onChange, isWrong = false, describedBy, className } = props;
  const control = {
    ...(isWrong && { 'aria-invalid': true as const, 'aria-describedby': describedBy }),
    className: cn(!isWrong && className),
  };
  return (
    <div className="flex items-center gap-gutter-sm">
      <TimeInput
        aria-label={`${label}, start`}
        value={start}
        onChange={(event) => onChange({ start: event.target.value, end })}
        {...control}
      />
      <span className="text-on-surface-variant" aria-hidden>
        –
      </span>
      <TimeInput
        aria-label={`${label}, end`}
        value={end}
        onChange={(event) => onChange({ start, end: event.target.value })}
        {...control}
      />
    </div>
  );
}
