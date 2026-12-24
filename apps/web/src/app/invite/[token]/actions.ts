'use server';

import { acceptInvitationSchema, membershipResponseSchema } from '@bookly/shared';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/error-messages';
import { text, type FormState } from '@/lib/forms';
import { START_PAGE } from '@/lib/redirect';
import { api, rememberBusiness } from '@/lib/session';

export async function acceptInvitation(_state: FormState, form: FormData): Promise<FormState> {
  const input = acceptInvitationSchema.safeParse({ token: text(form, 'token') });
  if (!input.success) return { error: errorMessage('INVITATION_NOT_FOUND') };
  try {
    const { tenantId } = await api('/invitations/accept', {
      method: 'POST',
      body: input.data,
      response: membershipResponseSchema,
    });
    await rememberBusiness(tenantId);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { error: errorMessage(error.code) };
  }
  return { goTo: START_PAGE };
}
