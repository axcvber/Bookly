import { startTransition, type FormEvent } from 'react';

/**
 * For `onSubmit`, next to `action` with the same function. After an action React
 * empties the form, and a select then forgets its value even when the action
 * returns it. Started this way, the form stays as it is. `action` remains for a
 * form that is sent before the page is ready.
 */
export const keepValues =
  (action: (form: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  };
