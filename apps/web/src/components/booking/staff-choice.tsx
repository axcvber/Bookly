import { ChoiceGroup } from '@/components/booking/choice-group';
import { StaffOption } from '@/components/booking/staff-option';

const ANYONE = 'anyone';

interface StaffChoiceProps {
  staff: { id: string; name: string; photoUrl: string | null }[];
  /** Null for "Anyone available", or when nobody is chosen */
  value: string | null;
  onChange: (id: string | null) => void;
  /** Starts with "Anyone available" */
  hasAnyone?: boolean;
}

export function StaffChoice({ staff, value, onChange, hasAnyone = false }: StaffChoiceProps) {
  return (
    <ChoiceGroup
      label="Staff"
      value={value ?? (hasAnyone ? ANYONE : null)}
      onValueChange={(next) => onChange(next === ANYONE ? null : next)}
      className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-4 sm:gap-gutter-md"
    >
      {hasAnyone && <StaffOption value={ANYONE} name="Anyone available" isAnyone />}
      {staff.map(({ id, name, photoUrl }) => (
        <StaffOption key={id} value={id} name={name} {...(photoUrl && { photo: photoUrl })} />
      ))}
    </ChoiceGroup>
  );
}
