'use server';

import {
  customerListSchema,
  customerNotesSchema,
  idSchema,
  updateCustomerSchema,
} from '@bookly/shared';
import { z } from 'zod';
import { ApiError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-messages';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';
import { loadCustomers } from './load-customers';
import type { CustomerPage } from './types';

// The ID of the business comes from the page, not the cookie.

const pathOf = (businessId: string, id: string) =>
  `/businesses/${idSchema.parse(businessId)}/customers/${idSchema.parse(id)}` as const;

const special = { CUSTOMER_NOT_FOUND: 'This customer does not exist any more.' };

export async function findCustomerPage(
  businessId: string,
  query: string,
  offset: number,
): Promise<CustomerPage> {
  return loadCustomers(idSchema.parse(businessId), customerListSchema.parse({ query, offset }));
}

export async function saveCustomer(_state: FormState, form: FormData): Promise<FormState> {
  const values = Object.fromEntries(
    ['name', 'email', 'phone'].map((name) => [name, text(form, name)]),
  );
  const input = updateCustomerSchema.safeParse(values);
  if (!input.success) {
    const phone = 'Enter a phone number, such as +45 12 34 56 78.';
    return { fields: fieldErrors(input.error, { phone }), values };
  }
  let fields: FormState['fields'];
  const error = await runChange(async () => {
    try {
      await api(pathOf(text(form, 'businessId'), text(form, 'customerId')), {
        ...{ method: 'PATCH', body: input.data, response: z.undefined() },
      });
    } catch (problem) {
      const isTaken = problem instanceof ApiError && problem.code === 'CUSTOMER_EMAIL_TAKEN';
      if (!isTaken) throw problem;
      fields = { email: errorMessage(problem.code) };
    }
  }, special);
  if (fields) return { fields, values };
  return error ? { error, values } : { isSaved: true };
}

export async function saveNotes(_state: FormState, form: FormData): Promise<FormState> {
  const values = { notes: text(form, 'notes') };
  const input = customerNotesSchema.safeParse(values);
  if (!input.success) return { fields: { notes: 'Use up to 2000 characters.' }, values };
  const error = await runChange(
    () =>
      api(`${pathOf(text(form, 'businessId'), text(form, 'customerId'))}/notes`, {
        ...{ method: 'PUT', body: input.data, response: z.undefined() },
      }),
    special,
  );
  return error ? { error, values } : { isSaved: true };
}

/** Returns what went wrong, or nothing. Then the page has to leave: it is about nobody. */
export async function eraseCustomer(businessId: string, id: string): Promise<string | undefined> {
  try {
    await api(`${pathOf(businessId, id)}/erase`, { method: 'POST', response: z.undefined() });
  } catch (error) {
    // Reloads the page, because an error often means that it was old.
    return runChange(() => Promise.reject(error as Error), special);
  }
}
