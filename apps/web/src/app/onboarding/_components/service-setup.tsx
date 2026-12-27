'use client';

import { useEffect, useRef, useState } from 'react';
import type { ServiceResponse } from '@bookly/shared';
import { PencilIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { useSaveAction } from '@/hooks/use-save-action';
import { saveService } from '@/lib/services/save-service';

interface SetupService extends ServiceResponse {
  /** For example "45 min · €85" */
  detail: string;
  /** For example "85.50" */
  typedPrice: string;
}

interface ServiceSetupProps {
  businessId: string;
  currency: string;
  services: SetupService[];
  /** They offer everything that is added here. */
  staffIds: string[];
}

export function ServiceSetup({ services, ...shared }: ServiceSetupProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The ID of a service, or a new one. Nothing open: the list only.
  const [open, setOpen] = useState<string | undefined>(services.length === 0 ? 'new' : undefined);
  const [saved, setSaved] = useState({ count: 0, message: '' });
  // The form is gone then. The first time, the list comes only with the answer.
  useEffect(() => {
    if (saved.count > 0) heading.current?.focus();
  }, [saved.count]);
  const editing = services.find(({ id }) => id === open);
  return (
    <>
      <p role="status" className="sr-only">
        {saved.message}
      </p>
      {services.length > 0 && (
        <Panel
          title="Your services"
          titleRef={heading}
          actions={
            !open && (
              <Button variant="secondary" onClick={() => setOpen('new')}>
                <PlusIcon aria-hidden />
                Add another
              </Button>
            )
          }
        >
          <ul className="flex flex-col gap-gutter-sm">
            {services.map(({ id, name, detail }) => (
              <ListRow key={id}>
                <div className="min-w-0 flex-1">
                  <p className="text-body-strong wrap-anywhere">{name}</p>
                  <p className="text-label-md text-on-surface-variant">{detail}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={`Edit ${name}`}
                  onClick={() => setOpen(id)}
                >
                  <PencilIcon aria-hidden />
                </Button>
              </ListRow>
            ))}
          </ul>
        </Panel>
      )}
      {open && (
        <ServiceForm
          key={open}
          {...shared}
          service={editing}
          onCancel={services.length > 0 ? () => setOpen(undefined) : undefined}
          onSaved={(name) => {
            setOpen(undefined);
            setSaved(({ count }) => ({ count: count + 1, message: `${name} saved` }));
          }}
        />
      )}
      <p className="text-label-md text-on-surface-variant">
        Descriptions, categories and time for cleaning up are under Services later.
      </p>
    </>
  );
}

interface ServiceFormProps extends Omit<ServiceSetupProps, 'services'> {
  /** Missing for a new one. */
  service: SetupService | undefined;
  onCancel: (() => void) | undefined;
  onSaved: (name: string) => void;
}

function ServiceForm(props: ServiceFormProps) {
  const { businessId, currency, staffIds, service, onCancel, onSaved } = props;
  const name = useRef('');
  const [state, action, isPending] = useSaveAction(
    (before, form) => {
      name.current = String(form.get('name'));
      if (!service) {
        form.set('hasStaff', 'yes');
        for (const id of staffIds) form.append('staffIds', id);
      }
      return saveService(before, form);
    },
    () => onSaved(name.current),
  );
  return (
    <Panel title={service ? `Edit ${service.name}` : 'Add a service'}>
      <Form
        {...{ state, action }}
        hidden={{
          ...{ businessId, currency, serviceId: service?.id ?? '' },
          // Not asked for here, so they stay as they are.
          ...{ categoryId: service?.categoryId ?? '', description: service?.description ?? '' },
          bufferBeforeMin: String(service?.bufferBeforeMin ?? 0),
          bufferAfterMin: String(service?.bufferAfterMin ?? 0),
        }}
        footer={
          <div className="flex flex-wrap gap-gutter-md">
            <Button type="submit" pendingLabel={isPending && 'Saving…'}>
              {service ? 'Save service' : 'Add service'}
            </Button>
            {onCancel && (
              <Button variant="neutral" disabled={isPending} onClick={onCancel}>
                Cancel
              </Button>
            )}
          </div>
        }
      >
        <Field label="Name" error={state.fields?.['name']}>
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete="off"
              maxLength={100}
              placeholder="For example Haircut"
              defaultValue={service?.name}
              required
            />
          )}
        </Field>
        <div className="grid items-start gap-gutter-lg sm:grid-cols-2">
          <Field label="Duration in minutes" error={state.fields?.['durationMin']}>
            {(control) => (
              <Input
                {...control}
                name="durationMin"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                defaultValue={service?.durationMin}
                required
              />
            )}
          </Field>
          <Field
            label={`Price in ${currency}`}
            description="0 if it is free."
            error={state.fields?.['price']}
          >
            {(control) => (
              <Input
                {...control}
                name="price"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={service?.typedPrice}
                required
              />
            )}
          </Field>
        </div>
      </Form>
    </Panel>
  );
}
