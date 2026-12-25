'use client';

import { useActionState, useState, useSyncExternalStore } from 'react';
import { AuthCard } from '@/components/auth/auth-card';
import { CurrencyField, TimezoneField } from '@/components/business/region-fields';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useFreshPage } from '@/hooks/use-fresh-page';
import { createBusiness } from '../_lib/actions';

interface BusinessFormProps {
  timezones: string[];
  currencies: { value: string; label: string }[];
  isFirst: boolean;
}

const neverChanges = () => () => {};
const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function BusinessForm({ timezones, currencies, isFirst }: BusinessFormProps) {
  const [state, action, isPending] = useActionState(createBusiness, {});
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
      <Form
        {...{ state, action }}
        footer={
          <Button type="submit" pendingLabel={(isPending || state.goTo) && 'Creating…'}>
            Create business
          </Button>
        }
      >
        <Field label="Business name" error={state.fields?.['name']}>
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete="organization"
              maxLength={100}
              defaultValue={state.values?.['name']}
              required
            />
          )}
        </Field>
        <TimezoneField
          timezones={timezones}
          placeholder="Choose a time zone"
          value={timezone}
          onChange={(event) => setChosen(event.target.value)}
          error={state.fields?.['timezone']}
          required
        />
        <CurrencyField
          currencies={currencies}
          placeholder="Choose a currency"
          defaultValue={state.values?.['currency'] ?? ''}
          error={state.fields?.['currency']}
          required
        />
      </Form>
    </AuthCard>
  );
}
