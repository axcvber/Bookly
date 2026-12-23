import { ChoiceGroup, ChoiceTile } from '@/components/booking/choice-group';

interface SegmentedControlProps {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string }[];
}

/** For switching a view, such as Day and Week. */
export function SegmentedControl({ options, ...group }: SegmentedControlProps) {
  return (
    <ChoiceGroup {...group} className="inline-flex rounded-tile bg-surface-container p-1">
      {options.map(({ value, label }) => (
        <ChoiceTile
          key={value}
          value={value}
          className="h-11 items-center rounded-md bg-transparent px-gutter-lg text-label-lg"
        >
          {label}
        </ChoiceTile>
      ))}
    </ChoiceGroup>
  );
}
