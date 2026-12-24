'use client';

import { useActionState, useState, useSyncExternalStore } from 'react';
import { AuthCard } from '@/components/auth/auth-card';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { useFreshPage } from '@/lib/use-fresh-page';
import { createBusiness } from './actions';

interface BusinessFormProps {
  timezones: string[];
  currencies: { value: string; label: string }[];
  isFirst: boolean;
}

const neverChanges = () => () => {};
const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const onCard = 'bg-surface-container';

export function BusinessForm({ timezones, currencies, isFirst }: BusinessFormProps) {
  const [state, action, isPending] = useActionState(createBusiness, { attempt: 0 });
  useFreshPage(state.goTo);
  const [chosen, setChosen] = useState<string>();
  // Empty on the server, which cannot know it.
  const guess = useSyncExternalStore(neverChanges, browserTimezone, () => '');
  const timezone = chosen ?? (timezones.includes(guess) ? guess : '');
  return (
    <AuthCard
      title={isFirst ? 'Create your business' : 'Create another business'}
      description="You can change this later in the settings."
    >
      {state.error && <Notice tone="error" title={state.error} />}
      <form action={action} className="flex flex-col gap-gutter-lg">
        <Field label="Business name" error={state.fields?.['name']}>
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete="organization"
              maxLength={100}
              defaultValue={state.values?.['name']}
              className={onCard}
              required
            />
          )}
        </Field>
        <Field
          label="Time zone"
          description="Opening hours and appointments use it."
          error={state.fields?.['timezone']}
        >
          {(control) => (
            <Select
              key={state.attempt}
              {...control}
              name="timezone"
              value={timezone}
              onChange={(event) => setChosen(event.target.value)}
              className={onCard}
              required
            >
              <option value="" disabled>
                Choose a time zone
              </option>
              {timezones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll('_', ' ')}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="Currency"
          description="Your prices use it."
          error={state.fields?.['currency']}
        >
          {(control) => (
            <Select
              key={state.attempt}
              {...control}
              name="currency"
              defaultValue={state.values?.['currency'] ?? ''}
              className={onCard}
              required
            >
              <option value="" disabled>
                Choose a currency
              </option>
              {currencies.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" pendingLabel={(isPending || state.goTo) && 'Creating…'}>
          Create business
        </Button>
      </form>
    </AuthCard>
  );
}
