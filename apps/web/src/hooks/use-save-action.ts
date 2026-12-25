import { startTransition, useActionState } from 'react';
import type { FormState } from '@/lib/forms/form-state';

/** Like `useActionState`, for a form that is done once it is saved. */
export function useSaveAction(
  save: (before: FormState, form: FormData) => Promise<FormState>,
  onSaved: (result: FormState) => void,
) {
  return useActionState(async (before: FormState, form: FormData) => {
    const result = await save(before, form);
    // Together with the new page, so that the focus goes to something that stays.
    if (result.isSaved) startTransition(() => onSaved(result));
    return result;
  }, {});
}
