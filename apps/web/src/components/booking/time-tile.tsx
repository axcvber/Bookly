import { ChoiceTile } from '@/components/booking/choice-group';

/** Around the tiles. A day can have many, so they are compact. */
export const timeGrid = 'grid grid-cols-3 gap-gutter-sm sm:grid-cols-5';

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
      className="h-control-height items-center justify-center px-gutter-sm text-title-md tabular-nums"
    >
      {time}
    </ChoiceTile>
  );
}
