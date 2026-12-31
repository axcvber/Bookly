'use server';

import { idSchema, policiesSchema } from '@bookly/shared';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { text, type FormState } from '@/lib/forms/form-state';

// As in the other actions, the ID of the business comes from the page, not the cookie.

export async function savePolicies(_state: FormState, form: FormData): Promise<FormState> {
  const number = (name: string) => Number(text(form, name));
  const policies = policiesSchema.parse({
    slotIntervalMin: number('slotIntervalMin'),
    minNoticeMin: number('minNoticeMin'),
    maxDaysAhead: number('maxDaysAhead'),
    freeCancellationMin: number('freeCancellationMin'),
    customersCanReschedule: text(form, 'customersCanReschedule') === 'yes',
    keepsLatePayment: text(form, 'keepsLatePayment') === 'yes',
  });
  const error = await runChange(() =>
    api(`/businesses/${idSchema.parse(text(form, 'businessId'))}/policies`, {
      ...{ method: 'PUT', body: policies, response: policiesSchema },
    }),
  );
  return error ? { error } : { isSaved: true };
}
