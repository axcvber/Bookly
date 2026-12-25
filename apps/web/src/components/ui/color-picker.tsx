'use client';

import { useId } from 'react';
import { CheckIcon } from 'lucide-react';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { accentTokens } from '@/lib/theme/accent';
import { DEFAULT_ACCENT } from '@/lib/theme/accent-presets';
import { cn } from '@/lib/cn';

interface ColorPickerProps {
  label: string;
  /** Of the field in the form */
  name: string;
  options: { value: string; label: string }[];
  /** #rrggbb, or whatever was typed so far */
  value: string;
  onValueChange: (value: string) => void;
  error?: string | undefined;
}

/** A few colours to choose from, and a field for any other one. */
export function ColorPicker({
  label,
  name,
  options,
  value,
  onValueChange,
  error,
}: ColorPickerProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-gutter-md">
      <div role="radiogroup" aria-labelledby={id} className="flex flex-col gap-2">
        <span id={id} className="text-label-md">
          {label}
        </span>
        <div className="flex flex-wrap gap-gutter-sm">
          {options.map((option) => {
            const tokens = accentTokens(option.value);
            return (
              <label
                key={option.value}
                title={option.label}
                style={{
                  backgroundColor: tokens['--color-primary'],
                  color: tokens['--color-on-primary'],
                }}
                className={cn(
                  'group/color relative flex size-11 cursor-pointer items-center justify-center rounded-full',
                  'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
                )}
              >
                <input
                  type="radio"
                  className="sr-only"
                  // Not the name of the field: only the text below is sent.
                  name={id}
                  aria-label={option.label}
                  checked={option.value === value.toLowerCase()}
                  onChange={() => onValueChange(option.value)}
                />
                <CheckIcon
                  className="invisible size-5 group-has-checked/color:visible"
                  aria-hidden
                />
              </label>
            );
          })}
        </div>
      </div>
      <Field
        label="Your own colour"
        description={`As a code, such as ${DEFAULT_ACCENT}.`}
        error={error}
      >
        {(control) => (
          <Input
            {...control}
            name={name}
            value={value}
            onChange={(event) => onValueChange(event.target.value)}
            maxLength={7}
            autoComplete="off"
            spellCheck={false}
            className="max-w-40"
          />
        )}
      </Field>
    </div>
  );
}
