'use server';

import { businessResponseSchema, createBusinessSchema } from '@bookly/shared';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/error-messages';
import { fieldErrors, text, type FormState } from '@/lib/forms';
import { START_PAGE } from '@/lib/redirect';
import { api, rememberBusiness } from '@/lib/session';

export interface BusinessFormState extends FormState {
  /** Counts the answers, because a select only takes new values when it is new. */
  attempt: number;
}

export async function createBusiness(
  { attempt }: BusinessFormState,
  form: FormData,
): Promise<BusinessFormState> {
  const values = {
    name: text(form, 'name'),
    timezone: text(form, 'timezone'),
    currency: text(form, 'currency'),
  };
  const input = createBusinessSchema.safeParse(values);
  if (!input.success) {
    return { fields: fieldErrors(input.error), values, attempt: attempt + 1 };
  }
  try {
    const { id } = await api('/businesses', {
      method: 'POST',
      body: input.data,
      response: businessResponseSchema,
    });
    await rememberBusiness(id);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { error: errorMessage(error.code), values, attempt: attempt + 1 };
  }
  return { goTo: START_PAGE, values, attempt: attempt + 1 };
}
