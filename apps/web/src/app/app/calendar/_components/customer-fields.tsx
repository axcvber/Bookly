import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Combobox, type Suggestion } from '@/components/ui/combobox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { FormState } from '@/lib/forms/form-state';
import { findCustomers } from '../_lib/appointment-actions';

/** For `invalidateQueries`, after a booking that can have added someone. */
export const customersKey = 'customers';

/** Stays the same until nothing was typed for a moment. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface CustomerFieldsProps {
  businessId: string;
  fields: FormState['fields'];
}

/** Someone who is saved, or the details of someone new. */
export function CustomerFields({ businessId, fields }: CustomerFieldsProps) {
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<Suggestion>();
  const query = useSettled(name.trim());
  const { data: suggestions = [] } = useQuery({
    queryKey: [customersKey, businessId, query],
    queryFn: () => findCustomers(businessId, query),
    enabled: query.length >= 2 && !chosen,
    staleTime: 30_000,
  });

  if (chosen) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-label-md">Customer</p>
        <input type="hidden" name="customerId" value={chosen.id} />
        <div className="flex items-center gap-gutter-md rounded-tile bg-surface-container-low p-gutter-md">
          <div className="min-w-0 flex-1">
            <p className="text-body-strong wrap-anywhere">{chosen.label}</p>
            {chosen.detail && (
              <p className="text-label-md wrap-anywhere text-on-surface-variant">{chosen.detail}</p>
            )}
          </div>
          <Button variant="neutral" autoFocus onClick={() => setChosen(undefined)}>
            Change
          </Button>
        </div>
      </div>
    );
  }
  return (
    <>
      <Field
        label="Customer"
        description="Type a name, phone number or email to find someone who is saved."
        error={fields?.['name']}
      >
        {(control) => (
          <Combobox
            {...control}
            name="name"
            maxLength={100}
            value={name}
            onValueChange={setName}
            suggestions={query.length >= 2 && name.trim().length >= 2 ? suggestions : []}
            onSelect={setChosen}
            listLabel="Saved customers"
          />
        )}
      </Field>
      <div className="grid gap-gutter-lg sm:grid-cols-2">
        <Field label="Phone (optional)" error={fields?.['phone']}>
          {(control) => (
            <Input {...control} name="phone" type="tel" autoComplete="off" maxLength={30} />
          )}
        </Field>
        <Field label="Email (optional)" error={fields?.['email']}>
          {(control) => (
            <Input {...control} name="email" type="email" autoComplete="off" maxLength={254} />
          )}
        </Field>
      </div>
    </>
  );
}
