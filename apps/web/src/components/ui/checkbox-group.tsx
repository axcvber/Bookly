import { useId, type ReactNode } from 'react';
import { CheckIcon } from 'lucide-react';
import { FieldError } from '@/components/ui/field';
import { cn } from '@/lib/cn';

interface CheckboxGroupProps {
  label: string;
  description?: ReactNode;
  /** The form sends it once for each ticked option. */
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string[];
  error?: ReactNode;
}

/** Several choices out of a list. For one choice, use tiles or a select. */
export function CheckboxGroup(props: CheckboxGroupProps) {
  const { label, description, name, options, defaultValue = [], error } = props;
  const id = useId();
  const describedBy = cn(description && `${id}-description`, error && `${id}-error`);
  return (
    <fieldset aria-describedby={describedBy || undefined} className="min-w-0">
      <legend className="mb-2 text-label-md">{label}</legend>
      <div className="flex flex-wrap gap-gutter-sm">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              // Relative, so that the hidden input inside stays with its label.
              'group/check relative flex min-h-11 cursor-pointer items-center gap-2 rounded-tile bg-surface-container px-3 py-2 text-label-lg transition-colors duration-150 ease-enter hover:bg-accent',
              'has-checked:bg-primary-tint has-checked:text-on-primary-tint has-checked:hover:brightness-95',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
            )}
          >
            <input
              type="checkbox"
              name={name}
              value={option.value}
              defaultChecked={defaultValue.includes(option.value)}
              className="sr-only"
            />
            <span
              className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-surface-container-lowest group-has-checked/check:bg-primary group-has-checked/check:text-on-primary"
              aria-hidden
            >
              <CheckIcon className="invisible size-4 group-has-checked/check:visible" />
            </span>
            <span className="min-w-0 wrap-anywhere">{option.label}</span>
          </label>
        ))}
      </div>
      {description && (
        <p id={`${id}-description`} className="mt-2 text-label-md text-on-surface-variant">
          {description}
        </p>
      )}
      {error && (
        <div className="mt-2">
          <FieldError id={`${id}-error`}>{error}</FieldError>
        </div>
      )}
    </fieldset>
  );
}
