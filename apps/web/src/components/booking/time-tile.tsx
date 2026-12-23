import { ChoiceTile } from '@/components/booking/choice-group';

interface TimeTileProps {
  value: string;
  /** For example "13:15" */
  time: string;
  disabled?: boolean;
}

export function TimeTile({ value, time, disabled }: TimeTileProps) {
  return (
    <ChoiceTile
      value={value}
      disabled={disabled}
      className="h-16 items-center justify-center px-gutter-lg text-headline-md tabular-nums"
    >
      {time}
    </ChoiceTile>
  );
}
