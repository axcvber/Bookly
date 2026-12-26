import { CircleCheckIcon } from 'lucide-react';
import { checkIcon, ChoiceTile, secondaryText } from '@/components/booking/choice-group';
import { cn } from '@/lib/cn';

interface ServiceTileProps {
  value: string;
  name: string;
  description?: string | null;
  /** For example "45 min" */
  duration: string;
  /** For example "€85" */
  price: string;
  disabled?: boolean;
}

export function ServiceTile(props: ServiceTileProps) {
  const { value, name, description, duration, price, disabled } = props;
  return (
    <ChoiceTile
      value={value}
      disabled={disabled}
      className="items-center justify-between gap-gutter-lg p-gutter-lg sm:p-panel-pad"
    >
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-body-strong wrap-anywhere">{name}</span>
        {description && (
          <span className={cn('text-body-md wrap-anywhere', secondaryText)}>{description}</span>
        )}
        <span className={cn('text-label-md tabular-nums', secondaryText)}>{duration}</span>
      </span>
      <span className="flex shrink-0 items-center gap-gutter-sm">
        <span className="text-title-md tabular-nums">{price}</span>
        <CircleCheckIcon
          className={cn(checkIcon, 'hidden size-5 group-has-checked/tile:block')}
          aria-hidden
        />
      </span>
    </ChoiceTile>
  );
}
