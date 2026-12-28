'use client';

import { useActionState, useState } from 'react';
import { MAX_NOTES_LENGTH } from '@bookly/shared';
import { SaveRow } from '@/components/dashboard/save-row';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Panel } from '@/components/ui/panel';
import { Textarea } from '@/components/ui/textarea';
import { saveNotes } from '../../_lib/actions';

interface NotesFormProps {
  businessId: string;
  customerId: string;
  notes: string | null;
}

export function NotesForm({ businessId, customerId, notes }: NotesFormProps) {
  const [state, action, isPending] = useActionState(saveNotes, {});
  const [isChanged, setIsChanged] = useState(false);
  return (
    <Panel title="Notes">
      <Form
        state={state}
        action={(form) => {
          setIsChanged(false);
          action(form);
        }}
        onChange={() => setIsChanged(true)}
        hidden={{ businessId, customerId }}
        footer={<SaveRow label="Save notes" {...{ state, isPending, isChanged }} />}
      >
        <Field
          label="About this customer"
          description="Only owners and admins see this. It is part of the copy that customers get when they ask for their data."
          error={state.fields?.['notes']}
        >
          {(control) => (
            <Textarea
              {...control}
              name="notes"
              maxLength={MAX_NOTES_LENGTH}
              defaultValue={notes ?? ''}
            />
          )}
        </Field>
      </Form>
    </Panel>
  );
}
