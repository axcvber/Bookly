'use server';

import {
  changeRoleSchema,
  idSchema,
  invitationResponseSchema,
  inviteMemberSchema,
  memberResponseSchema,
} from '@bookly/shared';
import { z } from 'zod';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

// Every action gets the ID of the business that the page showed. The cookie may
// already name another one, chosen in a second tab. The API checks the role.

const target = z.object({ businessId: idSchema, id: idSchema });

export interface InviteState extends FormState {
  /** Shown once. It is not stored anywhere. */
  invitation?: { url: string; email: string };
}

async function createInvitation(businessId: string, input: unknown): Promise<InviteState> {
  const invitation = inviteMemberSchema.safeParse(input);
  if (!invitation.success) return { fields: fieldErrors(invitation.error) };
  let url = '';
  const error = await runChange(
    async () => {
      const path = `/businesses/${idSchema.parse(businessId)}/invitations` as const;
      const created = await api(path, {
        method: 'POST',
        body: invitation.data,
        response: invitationResponseSchema,
      });
      url = created.url;
    },
    { ALREADY_MEMBER: 'This person is already on the team.' },
  );
  return error ? { error } : { invitation: { url, email: invitation.data.email } };
}

export async function invite(_state: InviteState, form: FormData): Promise<InviteState> {
  const values = { email: text(form, 'email'), role: text(form, 'role') };
  return { ...(await createInvitation(text(form, 'businessId'), values)), values };
}

/** Inviting the same address again replaces the old link. */
export async function renewInvitation(
  businessId: string,
  email: string,
  role: string,
): Promise<InviteState> {
  return createInvitation(businessId, { email, role });
}

export async function cancelInvitation(businessId: string, id: string) {
  return runChange(
    () => {
      const input = target.parse({ businessId, id });
      return api(`/businesses/${input.businessId}/invitations/${input.id}`, {
        method: 'DELETE',
        response: z.undefined(),
      });
    },
    { INVITATION_NOT_FOUND: 'This invitation was already used or cancelled.' },
  );
}

export async function changeRole(businessId: string, id: string, role: string) {
  return runChange(() => {
    const input = target.parse({ businessId, id });
    return api(`/businesses/${input.businessId}/members/${input.id}`, {
      method: 'PATCH',
      body: changeRoleSchema.parse({ role }),
      response: memberResponseSchema,
    });
  });
}

export async function removeMember(businessId: string, id: string) {
  return runChange(() => {
    const input = target.parse({ businessId, id });
    return api(`/businesses/${input.businessId}/members/${input.id}`, {
      method: 'DELETE',
      response: z.undefined(),
    });
  });
}
