'use client';

import { useRef, useState } from 'react';
import { ArrowLeftIcon, MailIcon, PencilIcon, PhoneIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal, ModalForm, ModalHeader } from '@/components/ui/modal';
import { TextLink } from '@/components/ui/text-link';
import { useSaveAction } from '@/hooks/use-save-action';
import { saveCustomer } from '../../_lib/actions';
import type { CustomerDetails } from '../../_lib/types';

interface CustomerHeaderProps {
  businessId: string;
  customer: CustomerDetails;
}

export function CustomerHeader({ businessId, customer }: CustomerHeaderProps) {
  const { name, email, phone, since, counts } = customer;
  const [isEditing, setIsEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const contact = 'flex min-h-11 items-center gap-gutter-sm wrap-anywhere';
  const icon = 'size-5 shrink-0 text-on-surface-variant';
  return (
    <div className="flex flex-col items-start gap-gutter-md">
      <TextLink href="/app/customers" className="flex min-h-11 items-center gap-gutter-sm">
        <ArrowLeftIcon className="size-5" aria-hidden />
        All customers
      </TextLink>
      <div className="flex w-full flex-col gap-gutter-lg rounded-panel bg-surface-container-lowest p-panel-pad">
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-start gap-gutter-lg">
            <h1 className="min-w-0 flex-1 text-headline-lg wrap-anywhere">{name}</h1>
            <Button ref={editButton} variant="neutral" onClick={() => setIsEditing(true)}>
              <PencilIcon aria-hidden />
              Edit
            </Button>
          </div>
          {/* Below the button, so that an email has the whole width on a phone. */}
          <div className="flex flex-wrap gap-x-gutter-lg">
            {phone && (
              <TextLink href={`tel:${phone.replaceAll(/[^+\d]/g, '')}`} className={contact}>
                <PhoneIcon className={icon} aria-hidden />
                {phone}
              </TextLink>
            )}
            {email && (
              <TextLink href={`mailto:${email}`} className={contact}>
                <MailIcon className={icon} aria-hidden />
                {email}
              </TextLink>
            )}
            {!phone && !email && (
              <p className="text-body-md text-on-surface-variant">No contact details</p>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-gutter-sm lg:grid-cols-4">
          <Fact label="Appointments" value={counts.appointments} />
          <Fact label="Cancelled" value={counts.cancelled} />
          <Fact label="No-shows" value={counts.noShows} />
          <Fact label="Customer since" value={since} />
        </dl>
      </div>
      <Modal open={isEditing} onOpenChange={setIsEditing} returnFocusTo={editButton}>
        <ContactForm {...{ businessId, customer }} onSaved={() => setIsEditing(false)} />
      </Modal>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col gap-1 rounded-tile bg-surface-container-low p-gutter-md">
      <dt className="text-label-md text-on-surface-variant">{label}</dt>
      <dd className="text-title-md tabular-nums">{value}</dd>
    </div>
  );
}

function ContactForm({
  businessId,
  customer: { id, name, email, phone },
  onSaved,
}: CustomerHeaderProps & { onSaved: () => void }) {
  const [state, action, isPending] = useSaveAction(saveCustomer, onSaved);
  return (
    <>
      <ModalHeader title="Edit customer" />
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel="Save"
        pendingLabel="Saving…"
        hidden={{ businessId, customerId: id }}
      >
        <Field label="Name" error={state.fields?.['name']}>
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete="off"
              maxLength={100}
              defaultValue={name}
              required
            />
          )}
        </Field>
        <Field label="Phone (optional)" error={state.fields?.['phone']}>
          {(control) => (
            <Input
              {...control}
              name="phone"
              type="tel"
              autoComplete="off"
              maxLength={30}
              defaultValue={phone ?? ''}
            />
          )}
        </Field>
        <Field
          label="Email (optional)"
          description="Emails about existing appointments also go to this address from now on."
          error={state.fields?.['email']}
        >
          {(control) => (
            <Input
              {...control}
              name="email"
              type="email"
              autoComplete="off"
              maxLength={254}
              defaultValue={email ?? ''}
            />
          )}
        </Field>
      </ModalForm>
    </>
  );
}
