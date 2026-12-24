'use client';

import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CopyField } from '@/components/ui/copy-field';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { Select } from '@/components/ui/select';
import { keepValues } from '@/lib/submit';
import { invite } from './actions';

export interface NewLink {
  url: string;
  email: string;
}

const abilities: Record<string, string> = {
  staff: 'Sees their own calendar, bookings and time off.',
  admin: 'Manages services, staff, customers, settings and the team, but not owners.',
};

interface InviteDialogProps {
  businessId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function InviteDialog({ businessId, open, onOpenChange }: InviteDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Inside, so that it starts empty each time. */}
        <InviteForm businessId={businessId} />
      </DialogContent>
    </Dialog>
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
      <DialogTitle>Invite someone</DialogTitle>
      <DialogDescription>You get a link to send them yourself.</DialogDescription>
      {state.error && <Notice tone="error" title={state.error} />}
      <form action={action} onSubmit={keepValues(action)} className="flex flex-col gap-gutter-lg">
        <input type="hidden" name="businessId" value={businessId} />
        <Field label="Email" error={state.fields?.['email']}>
          {(control) => (
            <Input
              {...control}
              name="email"
              type="email"
              autoComplete="off"
              defaultValue={state.values?.['email']}
              className="bg-surface-container"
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
              className="bg-surface-container"
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </Select>
          )}
        </Field>
        <DialogFooter>
          <DialogClose render={<Button variant="neutral" />}>Go back</DialogClose>
          <Button type="submit" pendingLabel={isPending && 'Creating…'}>
            Create link
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

interface LinkDialogProps {
  /** Stays while the dialog closes, so that it does not empty first. */
  link: NewLink | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** For a link that replaces an earlier one. */
export function LinkDialog({ link, open, onOpenChange }: LinkDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{link && <LinkMessage {...link} />}</DialogContent>
    </Dialog>
  );
}

function LinkMessage({ url, email }: NewLink) {
  return (
    <>
      <DialogTitle>Send this link</DialogTitle>
      <DialogDescription className="wrap-anywhere">
        It works once, for 7 days, and only for{' '}
        <strong className="text-body-strong text-on-surface">{email}</strong>. Copy it now: we
        cannot show it again.
      </DialogDescription>
      <CopyField label="Invitation link" value={url} copyLabel="Copy link" />
      <DialogFooter>
        <DialogClose render={<Button variant="neutral" />}>Done</DialogClose>
      </DialogFooter>
    </>
  );
}
