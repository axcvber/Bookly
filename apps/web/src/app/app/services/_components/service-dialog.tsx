'use client';

import { useState } from 'react';
import { onlineMinimum, type PaymentMode, type ServiceCategoryResponse } from '@bookly/shared';
import { CheckboxGroup } from '@/components/ui/checkbox-group';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal, ModalForm, ModalHeader, type ModalControl } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useSaveAction } from '@/hooks/use-save-action';
import type { FormState } from '@/lib/forms/form-state';
import { saveService } from '@/lib/services/save-service';
import type { PaymentSetup, Service, StaffChoice } from '../_lib/types';

interface FormProps {
  businessId: string;
  currency: string;
  paymentSetup: PaymentSetup;
  categories: ServiceCategoryResponse[];
  staff: StaffChoice[];
  /** Missing for a new one. */
  service?: Service;
  onSaved: () => void;
}

type ServiceDialogProps = ModalControl & Omit<FormProps, 'onSaved'>;

export function ServiceDialog({ open, onOpenChange, returnFocusTo, ...form }: ServiceDialogProps) {
  return (
    <Modal {...{ open, onOpenChange, returnFocusTo }} className="sm:max-w-lg">
      <ServiceForm {...form} onSaved={() => onOpenChange(false)} />
    </Modal>
  );
}

function ServiceForm({ onSaved, ...props }: FormProps) {
  // Fixed while the form is open. The price was typed for this currency, and the
  // API refuses it if the business has changed to another one.
  const [{ businessId, currency, service }] = useState(props);
  const { categories, staff, paymentSetup } = props;
  const [state, action, isPending] = useSaveAction(saveService, onSaved);
  const minutes = { type: 'number', inputMode: 'numeric', min: 0, step: 1 } as const;
  return (
    <>
      <ModalHeader title={service ? 'Edit service' : 'Add a service'} />
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel={service ? 'Save service' : 'Add service'}
        pendingLabel="Saving…"
        hidden={{
          ...{ businessId, currency, serviceId: service?.id ?? '' },
          // Without the checkboxes, nobody is ticked, but nothing may change.
          ...(staff.length > 0 && { hasStaff: 'yes' }),
        }}
      >
        <Field label="Name" error={state.fields?.['name']}>
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete="off"
              maxLength={100}
              defaultValue={service?.name}
              required
            />
          )}
        </Field>
        {categories.length > 0 && (
          <Field label="Category" error={state.fields?.['categoryId']}>
            {(control) => (
              <Select
                {...control}
                name="categoryId"
                defaultValue={service?.categoryId ?? ''}
                options={[
                  { value: '', label: 'No category' },
                  ...categories.map(({ id, name }) => ({ value: id, label: name })),
                ]}
              />
            )}
          </Field>
        )}
        <Field
          label="Description"
          description="Optional. Customers see it on your booking page."
          error={state.fields?.['description']}
        >
          {(control) => (
            <Textarea
              {...control}
              name="description"
              maxLength={500}
              defaultValue={service?.description ?? ''}
            />
          )}
        </Field>
        <div className="grid items-start gap-gutter-lg sm:grid-cols-2">
          <Field label="Duration in minutes" error={state.fields?.['durationMin']}>
            {(control) => (
              <Input
                {...control}
                {...minutes}
                name="durationMin"
                defaultValue={service?.durationMin}
                required
              />
            )}
          </Field>
          <Field label={`Price in ${currency}`} error={state.fields?.['price']}>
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
        <PaymentFields {...{ currency, service, paymentSetup }} errors={state.fields} />
        <fieldset className="flex flex-col gap-gutter-lg" aria-describedby="buffers">
          <div className="flex flex-col gap-gutter-xs">
            <legend className="float-left text-title-md">Time around it</legend>
            <p id="buffers" className="text-label-md text-on-surface-variant">
              For preparing or cleaning up. It is kept free, but customers don’t see it.
            </p>
          </div>
          <div className="grid items-start gap-gutter-lg sm:grid-cols-2">
            <Field label="Minutes before" error={state.fields?.['bufferBeforeMin']}>
              {(control) => (
                <Input
                  {...control}
                  {...minutes}
                  name="bufferBeforeMin"
                  defaultValue={service?.bufferBeforeMin ?? 0}
                />
              )}
            </Field>
            <Field label="Minutes after" error={state.fields?.['bufferAfterMin']}>
              {(control) => (
                <Input
                  {...control}
                  {...minutes}
                  name="bufferAfterMin"
                  defaultValue={service?.bufferAfterMin ?? 0}
                />
              )}
            </Field>
          </div>
        </fieldset>
        {staff.length > 0 && (
          <CheckboxGroup
            label="Who offers it"
            name="staffIds"
            options={staff.map(({ id, name }) => ({ value: id, label: name }))}
            defaultValue={service?.staffIds ?? staff.map(({ id }) => id)}
          />
        )}
      </ModalForm>
    </>
  );
}

interface PaymentFieldsProps {
  currency: string;
  service: Service | undefined;
  paymentSetup: PaymentSetup;
  errors: FormState['fields'];
}

const modes: Record<PaymentMode, string> = {
  none: 'At the appointment',
  deposit: 'Deposit online',
  full: 'Full price online',
};

function PaymentFields({ currency, service, paymentSetup, errors }: PaymentFieldsProps) {
  const saved = service?.paymentMode ?? 'none';
  const [mode, setMode] = useState<string>(saved);
  const reason = whyNotOnline(paymentSetup, currency);
  return (
    <div className="grid items-start gap-gutter-lg sm:grid-cols-2">
      <Field
        label="Customers pay"
        description={reason}
        error={errors?.['paymentMode']}
        className={mode === 'deposit' ? 'min-w-0' : 'min-w-0 sm:col-span-2'}
      >
        {(control) => (
          <Select
            {...control}
            name="paymentMode"
            value={mode}
            onValueChange={setMode}
            options={Object.entries(modes).map(([value, label]) => ({
              ...{ value, label },
              // What was already chosen can stay, so that the rest can be changed.
              disabled: Boolean(reason) && value !== 'none' && value !== saved,
            }))}
          />
        )}
      </Field>
      {mode === 'deposit' && (
        <Field
          label={`Deposit in ${currency}`}
          description="They pay the rest at the appointment."
          error={errors?.['deposit']}
        >
          {(control) => (
            <Input
              {...control}
              name="deposit"
              inputMode="decimal"
              autoComplete="off"
              defaultValue={service?.typedDeposit}
              required
            />
          )}
        </Field>
      )}
    </div>
  );
}

function whyNotOnline({ canTakePayments, isOwner }: PaymentSetup, currency: string) {
  if (onlineMinimum(currency) === undefined) return `Customers cannot pay online in ${currency}.`;
  if (canTakePayments) return undefined;
  return isOwner
    ? 'To let customers pay online, connect Stripe under Settings, Payments.'
    : 'To let customers pay online, an owner has to connect Stripe in the settings.';
}
