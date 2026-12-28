'use server';

import { idSchema, remindersSchema } from '@bookly/shared';
import { z } from 'zod';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { text, type FormState } from '@/lib/forms/form-state';

// As in the other actions, the ID of the business comes from the page, not the cookie.

export async function saveReminders(_state: FormState, form: FormData): Promise<FormState> {
  const reminders = remindersSchema.parse({ offsetsMin: form.getAll('offsetMin').map(Number) });
  const error = await runChange(() =>
    api(`/businesses/${idSchema.parse(text(form, 'businessId'))}/reminders`, {
      ...{ method: 'PUT', body: reminders, response: remindersSchema },
    }),
  );
  return error ? { error } : { isSaved: true };
}

const change = (businessId: string, id: string, action: 'retry' | 'dismiss') =>
  runChange(() =>
    api(`/businesses/${idSchema.parse(businessId)}/notifications/${idSchema.parse(id)}/${action}`, {
      method: 'POST',
      response: z.undefined(),
    }),
  );

export const retryEmail = async (businessId: string, id: string) => change(businessId, id, 'retry');

export const dismissEmail = async (businessId: string, id: string) =>
  change(businessId, id, 'dismiss');
