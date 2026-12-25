import type { z } from 'zod';

/** What a Server Action answers when the form has to be shown again. */
export interface FormState {
  error?: string;
  /** What is wrong and how to fix it, by field name. */
  fields?: Record<string, string | undefined>;
  /** React empties the form after an action, so these fill it again. Never a password. */
  values?: Record<string, string>;
  /** It worked, and the form can close or say so. */
  isSaved?: boolean;
  /** It worked: open this page with useFreshPage. */
  goTo?: string;
}

const messages: Record<string, string> = {
  email: 'Enter an email address, such as name@example.com.',
  password: 'Enter a password.',
  name: 'Enter a name of up to 100 characters.',
  timezone: 'Choose a time zone.',
  currency: 'Choose a currency.',
};

export const NEW_PASSWORD_HINT = 'Use 8 to 72 characters.';

export function fieldErrors(
  error: z.ZodError,
  special: Record<string, string> = {},
): Record<string, string> {
  const names = new Set(error.issues.map(({ path }) => String(path[0])));
  return Object.fromEntries(
    [...names].map((name) => [name, special[name] ?? messages[name] ?? 'Check this field.']),
  );
}

export function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
