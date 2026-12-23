import { CircleCheckIcon, UsersRoundIcon } from 'lucide-react';
import { checkIcon, ChoiceTile } from '@/components/booking/choice-group';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/cn';

interface StaffOptionProps {
  value: string;
  name: string;
  photo?: string;
  /** "Anyone available": shows an icon instead of a photo. */
  isAnyone?: boolean;
  disabled?: boolean;
}

export function StaffOption({ value, name, photo, isAnyone, disabled }: StaffOptionProps) {
  return (
    <ChoiceTile
      value={value}
      disabled={disabled}
      className="flex-col items-center gap-gutter-sm p-gutter-md text-center sm:p-gutter-lg"
    >
      <CircleCheckIcon
        className={cn(checkIcon, 'absolute top-2.5 right-2.5 size-4.5')}
        aria-hidden
      />
      {isAnyone ? (
        <span className="flex size-14 items-center justify-center rounded-full bg-surface-container text-on-surface">
          <UsersRoundIcon className="size-6" aria-hidden />
        </span>
      ) : (
        <Avatar
          name={name}
          src={photo}
          size="lg"
          className="group-hover/tile:bg-surface-container-lowest"
        />
      )}
      <span className="max-w-full text-label-md wrap-anywhere">{name}</span>
    </ChoiceTile>
  );
}
