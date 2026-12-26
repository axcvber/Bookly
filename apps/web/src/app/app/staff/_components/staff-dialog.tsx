'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImageUpload } from '@/components/business/image-upload';
import { CheckboxGroup } from '@/components/ui/checkbox-group';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal, ModalForm, ModalHeader, type ModalControl } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import type { FormState } from '@/lib/forms/form-state';
import { useSaveAction } from '@/hooks/use-save-action';
import { removePhoto, savePhoto, saveStaff } from '../_lib/actions';
import type { StaffChoices, StaffMember } from '../_lib/types';

interface FormProps {
  choices: StaffChoices;
  /** Missing for a new one. */
  person?: StaffMember;
  onSaved: (result: FormState) => void;
}

type StaffDialogProps = ModalControl & Omit<FormProps, 'onSaved'>;

export function StaffDialog({ open, onOpenChange, returnFocusTo, ...form }: StaffDialogProps) {
  const router = useRouter();
  const nextPage = useRef<string>(undefined);
  const openNextPage = () => {
    if (nextPage.current) router.push(nextPage.current);
    nextPage.current = undefined;
  };
  return (
    <Modal
      {...{ open, onOpenChange, returnFocusTo }}
      onClosed={openNextPage}
      className="sm:max-w-lg"
    >
      <StaffForm
        {...form}
        onSaved={({ goTo }) => {
          nextPage.current = goTo;
          onOpenChange(false);
        }}
      />
    </Modal>
  );
}

function StaffForm({ onSaved, ...props }: FormProps) {
  const { person } = props;
  // Fixed while the form is open: saving a photo reloads the page behind it.
  const [{ businessId, services, logins }] = useState(props.choices);
  const [state, action, isPending] = useSaveAction(saveStaff, onSaved);
  return (
    <>
      <ModalHeader title={person ? 'Edit staff member' : 'Add a staff member'} />
      {person && (
        <ImageUpload
          label="Photo"
          description="Customers see it when they choose. Saved as soon as you choose it."
          use="photo"
          shape="square"
          src={person.photoUrl}
          onSave={(form) => savePhoto(businessId, person.id, form)}
          onRemove={() => removePhoto(businessId, person.id)}
        />
      )}
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel={person ? 'Save' : 'Add staff member'}
        pendingLabel="Saving…"
        hidden={{ businessId, staffId: person?.id ?? '' }}
      >
        <Field label="Name" error={state.fields?.['name']}>
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete="off"
              maxLength={100}
              defaultValue={person?.name}
              required
            />
          )}
        </Field>
        <Field
          label="Job title"
          description="Optional, such as Senior stylist. Customers see it."
          error={state.fields?.['title']}
        >
          {(control) => (
            <Input
              {...control}
              name="title"
              autoComplete="off"
              maxLength={100}
              defaultValue={person?.title ?? ''}
            />
          )}
        </Field>
        <Field
          label="Login"
          description="Connects this person with someone who signs in to Bookly. You can invite people in the settings."
          error={state.fields?.['membershipId']}
        >
          {(control) => (
            <Select {...control} name="membershipId" defaultValue={person?.membershipId ?? ''}>
              <option value="">No login</option>
              {logins
                .filter(({ staffId }) => !staffId || staffId === person?.id)
                .map(({ id, email }) => (
                  <option key={id} value={id}>
                    {email}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        {services.length > 0 && (
          <CheckboxGroup
            label="Services"
            name="serviceIds"
            options={services.map(({ id, name }) => ({ value: id, label: name }))}
            defaultValue={(person?.services ?? services).map(({ id }) => id)}
            error={state.fields?.['serviceIds']}
          />
        )}
      </ModalForm>
    </>
  );
}
