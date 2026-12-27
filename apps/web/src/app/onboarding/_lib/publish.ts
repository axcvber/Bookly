'use server';

import { setPublished } from '@/lib/business/set-published';
import { updateProfile } from '@/lib/business/update-profile';
import { text, type FormState } from '@/lib/forms/form-state';

/** Saves the details first, so that the page is right from the first moment on. */
export async function publish(state: FormState, form: FormData): Promise<FormState> {
  const result = await updateProfile(state, form);
  if (!result.isSaved) return result;
  const error = await setPublished(text(form, 'businessId'), true);
  return error ? { error, ...(result.values && { values: result.values }) } : result;
}
