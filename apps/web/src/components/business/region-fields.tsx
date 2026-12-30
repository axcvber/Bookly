import { Field } from '@/components/ui/field';
import { Select, type SelectOption, type SelectProps } from '@/components/ui/select';

interface RegionFieldProps extends Pick<
  SelectProps,
  'value' | 'defaultValue' | 'onValueChange' | 'placeholder' | 'required'
> {
  error?: string | undefined;
}

export function TimezoneField({
  timezones,
  error,
  ...select
}: RegionFieldProps & { timezones: string[] }) {
  const options = timezones.map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }));
  return (
    <Field label="Time zone" description="Opening hours and appointments use it." error={error}>
      {(control) => <Select {...control} {...select} name="timezone" options={options} />}
    </Field>
  );
}

export function CurrencyField({
  currencies,
  error,
  ...select
}: RegionFieldProps & { currencies: SelectOption[] }) {
  return (
    <Field label="Currency" description="Your prices use it." error={error}>
      {(control) => <Select {...control} {...select} name="currency" options={currencies} />}
    </Field>
  );
}

export function CountryField({
  countries,
  error,
  ...select
}: RegionFieldProps & { countries: SelectOption[] }) {
  return (
    <Field
      label="Country"
      description="Only needed to take payments online. Customers do not see it."
      error={error}
    >
      {(control) => (
        <Select
          {...control}
          {...select}
          name="country"
          placeholder="Choose a country"
          options={countries}
        />
      )}
    </Field>
  );
}
