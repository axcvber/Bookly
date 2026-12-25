'use client';

import { useState } from 'react';
import type { ServiceCategoryResponse } from '@bookly/shared';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal, ModalForm, ModalHeader, type ModalControl } from '@/components/ui/modal';
import { useSaveAction } from '@/lib/use-save-action';
import { saveCategory } from './actions';

interface FormProps {
  businessId: string;
  /** Missing for a new one. */
  category?: ServiceCategoryResponse;
  onSaved: () => void;
}

type CategoryDialogProps = ModalControl & Omit<FormProps, 'onSaved'>;

export function CategoryDialog({ businessId, category, ...modal }: CategoryDialogProps) {
  return (
    <Modal {...modal}>
      <CategoryForm
        businessId={businessId}
        {...(category && { category })}
        onSaved={() => modal.onOpenChange(false)}
      />
    </Modal>
  );
}

function CategoryForm({ onSaved, ...props }: FormProps) {
  const [{ businessId, category }] = useState(props);
  const [state, action, isPending] = useSaveAction(saveCategory, onSaved);
  return (
    <>
      <ModalHeader
        title={category ? 'Rename category' : 'Add a category'}
        description="Categories group your services on the booking page, such as “Hair” and “Colour”."
      />
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel={category ? 'Rename' : 'Add category'}
        pendingLabel="Saving…"
        hidden={{ businessId, categoryId: category?.id ?? '' }}
      >
        <Field label="Name" error={state.fields?.['name']}>
          {(control) => (
            <Input
              {...control}
              name="name"
              autoComplete="off"
              maxLength={100}
              defaultValue={category?.name}
              className="bg-surface-container"
              required
            />
          )}
        </Field>
      </ModalForm>
    </>
  );
}
