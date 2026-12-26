'use server';

import {
  idSchema,
  imageKindSchema,
  profileResponseSchema,
  updateProfileSchema,
  type ImageKind,
} from '@bookly/shared';
import { refresh } from 'next/cache';
import { ApiError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-messages';
import { fieldErrors, text, type FormState } from '@/lib/forms/form-state';
import { runChange } from '@/lib/api/run-change';
import { api } from '@/lib/auth/session';

// As in actions.ts, the ID of the business comes from the page, not the cookie.

const SLUG_HINT = 'Use letters from a to z, digits and single hyphens, up to 60 characters.';

export async function updateProfile(_state: FormState, form: FormData): Promise<FormState> {
  const names = Object.keys(updateProfileSchema.shape);
  const values = Object.fromEntries(names.map((name) => [name, text(form, name)]));
  const input = updateProfileSchema.safeParse(values);
  if (!input.success) {
    const fields = fieldErrors(input.error, {
      slug: SLUG_HINT,
      accentColor: 'Enter a colour code, such as #005136.',
      address: 'Use up to 200 characters.',
      phone: 'Enter a phone number, such as +45 12 34 56 78.',
      contactEmail: 'Enter an email address, such as name@example.com.',
    });
    return { fields, values };
  }
  try {
    await api(`/businesses/${idSchema.parse(text(form, 'businessId'))}/profile`, {
      method: 'PATCH',
      body: input.data,
      response: profileResponseSchema,
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === 'SLUG_TAKEN') {
      return {
        fields: { slug: 'Another business already uses this address. Choose another one.' },
        values,
      };
    }
    if (error.code === 'HAS_UPCOMING_APPOINTMENTS') {
      return { fields: { timezone: errorMessage(error.code) }, values };
    }
    if (error.code === 'PRICE_TOO_HIGH') {
      return {
        fields: { currency: 'One of your prices would be too high in this currency.' },
        values,
      };
    }
    return { error: errorMessage(error.code), values };
  }
  // The menu shows the name, too.
  refresh();
  return { isSaved: true, values };
}

/** Returns what went wrong, or nothing. */
async function changeImage(
  businessId: string,
  kind: ImageKind,
  request: { method: 'PUT'; body: FormData } | { method: 'DELETE' },
): Promise<string | undefined> {
  const path =
    `/businesses/${idSchema.parse(businessId)}/images/${imageKindSchema.parse(kind)}` as const;
  return runChange(() => api(path, { ...request, response: profileResponseSchema }));
}

export async function saveImage(businessId: string, kind: ImageKind, form: FormData) {
  const file = form.get('file');
  if (!(file instanceof Blob)) return errorMessage('IMAGE_NOT_VALID');
  const body = new FormData();
  body.set('file', file, kind);
  return changeImage(businessId, kind, { method: 'PUT', body });
}

export async function removeImage(businessId: string, kind: ImageKind) {
  return changeImage(businessId, kind, { method: 'DELETE' });
}
