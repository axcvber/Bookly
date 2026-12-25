'use server';

import { businessResponseSchema, createBusinessSchema } from '@bookly/shared';
import { ApiError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-messages';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';
import { START_PAGE } from '@/lib/auth/redirect';
import { api, rememberBusiness } from '@/lib/auth/session';

export async function createBusiness(_state: FormState, form: FormData): Promise<FormState> {
  const values = {
    name: text(form, 'name'),
    timezone: text(form, 'timezone'),
    currency: text(form, 'currency'),
  };
  const input = createBusinessSchema.safeParse(values);
  if (!input.success) {
    return { fields: fieldErrors(input.error), values };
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
    return { error: errorMessage(error.code), values };
  }
  return { goTo: START_PAGE, values };
}
