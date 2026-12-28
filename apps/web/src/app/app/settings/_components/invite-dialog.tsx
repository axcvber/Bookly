'use client';

import { useActionState, useState } from 'react';
import { CopyField } from '@/components/ui/copy-field';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Modal,
  ModalFooter,
  ModalForm,
  ModalHeader,
  type ModalControl,
} from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { invite } from '../_lib/team-actions';

export interface NewLink {
  url: string;
  email: string;
}

const abilities: Record<string, string> = {
  staff: 'Sees their own calendar, bookings and time off.',
  admin: 'Manages services, staff, customers, settings and the team, but not owners.',
};

export function InviteDialog({ businessId, ...modal }: ModalControl & { businessId: string }) {
  return (
    <Modal {...modal}>
      <InviteForm businessId={businessId} />
    </Modal>
  );
}

function InviteForm(props: { businessId: string }) {
  // Fixed while the form is open: if another tab switched the business, the page
  // behind it follows, but this invitation is still for the first one.
  const [businessId] = useState(props.businessId);
  const [state, action, isPending] = useActionState(invite, {});
  const [role, setRole] = useState('staff');
  if (state.invitation) return <LinkMessage {...state.invitation} />;
  return (
    <>
      <ModalHeader
        title="Invite someone"
        description="They get an email with a link to join your team."
      />
      <ModalForm
        {...{ state, action, isPending }}
        submitLabel="Send invitation"
        pendingLabel="Sending…"
        hidden={{ businessId }}
      >
        <Field label="Email" error={state.fields?.['email']}>
          {(control) => (
            <Input
              {...control}
              name="email"
              type="email"
              autoComplete="off"
              defaultValue={state.values?.['email']}
              required
            />
          )}
        </Field>
        <Field label="Role" description={abilities[role]}>
          {(control) => (
            <Select
              {...control}
              name="role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </Select>
          )}
        </Field>
      </ModalForm>
    </>
  );
}

interface LinkDialogProps extends ModalControl {
  /** Stays while the dialog closes, so that it does not empty first. */
  link: NewLink | undefined;
}

/** For a link that replaces an earlier one. */
export function LinkDialog({ link, ...modal }: LinkDialogProps) {
  return <Modal {...modal}>{link && <LinkMessage {...link} />}</Modal>;
}

function LinkMessage({ url, email }: NewLink) {
  return (
    <>
      <ModalHeader
        title="Invitation sent"
        description={
          <>
            <strong className="text-body-strong text-on-surface">{email}</strong> gets an email with
            this link. It works once, for 7 days, and only for this address. If the email does not
            arrive, send the link yourself. We cannot show it again.
          </>
        }
      />
      <CopyField label="Invitation link" value={url} copyLabel="Copy link" />
      <ModalFooter closeLabel="Done" />
    </>
  );
}
