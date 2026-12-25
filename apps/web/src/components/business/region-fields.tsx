import type { ComponentProps } from 'react';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';

interface RegionFieldProps extends Omit<ComponentProps<typeof Select>, 'children' | 'name'> {
  error?: string | undefined;
  /** Shown while nothing is chosen, for a new business. */
  placeholder?: string;
}

const Placeholder = ({ children }: { children: string | undefined }) =>
  children && (
    <option value="" disabled>
      {children}
    </option>
  );

export function TimezoneField({
  timezones,
  error,
  placeholder,
  ...select
}: RegionFieldProps & { timezones: string[] }) {
  return (
    <Field label="Time zone" description="Opening hours and appointments use it." error={error}>
      {(control) => (
        <Select {...control} {...select} name="timezone">
          <Placeholder>{placeholder}</Placeholder>
          {timezones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll('_', ' ')}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

export function CurrencyField({
  currencies,
  error,
  placeholder,
  ...select
}: RegionFieldProps & { currencies: { value: string; label: string }[] }) {
  return (
    <Field label="Currency" description="Your prices use it." error={error}>
      {(control) => (
        <Select {...control} {...select} name="currency">
          <Placeholder>{placeholder}</Placeholder>
          {currencies.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
