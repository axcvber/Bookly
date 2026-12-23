import { CircleCheckIcon } from 'lucide-react';
import { checkIcon, ChoiceTile, secondaryText } from '@/components/booking/choice-group';
import { cn } from '@/lib/cn';

interface DayOptionProps {
  value: string;
  /** For example "Tue" */
  weekday: string;
  /** For example "22" */
  day: string;
  /** Read by screen readers, for example "Tuesday 22 December" */
  label: string;
  /** No times left, or closed. */
  disabled?: boolean;
}

export function DayOption({ value, weekday, day, label, disabled }: DayOptionProps) {
  return (
    <ChoiceTile
      value={value}
      disabled={disabled}
      className="min-w-16 shrink-0 flex-col items-center gap-0.5 px-1 py-gutter-md"
    >
      <span className="sr-only">{label}</span>
      <span className={cn('text-label-md', secondaryText)} aria-hidden>
        {weekday}
      </span>
      <span className="text-title-md tabular-nums" aria-hidden>
        {day}
      </span>
      <CircleCheckIcon className={cn(checkIcon, 'mt-1 size-4')} aria-hidden />
    </ChoiceTile>
  );
}
