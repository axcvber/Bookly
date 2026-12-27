import { startTransition, useActionState } from 'react';
import type { FormState } from '@/lib/forms/form-state';

/** Like `useActionState`, for a form that is done once it is saved. */
export function useSaveAction<State extends FormState = FormState>(
  save: (before: State | FormState, form: FormData) => Promise<State>,
  onSaved: (result: State) => void,
) {
  return useActionState<State | FormState, FormData>(async (before, form) => {
    const result = await save(before, form);
    // Together with the new page, so that the focus goes to something that stays.
    if (result.isSaved) startTransition(() => onSaved(result));
    return result;
  }, {});
}
