'use server';

import {
  DEMO_EMAIL_DOMAIN,
  emailSchema,
  newPasswordSchema,
  signInSchema,
  signUpSchema,
} from '@bookly/shared';
import { redirect } from 'next/navigation';
import { errorMessage } from '@/lib/api/error-messages';
import { fieldErrors, NEW_PASSWORD_HINT, text, type FormState } from '@/lib/forms/form-state';
import { pathOf, safeRedirect, START_PAGE } from '@/lib/auth/redirect';
import { createClient } from '@/lib/auth/supabase/server';
import { getEnv } from '@/lib/server-env';
import { countAttempt } from './count-attempt';

export interface EmailFormState extends FormState {
  /** An email went to this address, or would have if it has an account. */
  sentTo?: string;
  /** This address already has an account, so there is nothing to sign up. */
  existing?: string;
  /** The password was right, but the address is not confirmed. */
  unconfirmed?: string;
}

const nextOf = (form: FormData) => {
  const { WEB_URL } = getEnv();
  return safeRedirect(text(form, 'next'), WEB_URL);
};

export async function signIn(_state: EmailFormState, form: FormData): Promise<EmailFormState> {
  const values = { email: text(form, 'email') };
  const input = signInSchema.safeParse({ ...values, password: text(form, 'password') });
  if (!input.success) return { fields: fieldErrors(input.error), values };

  const refused = await countAttempt('sign-in', input.data.email);
  if (refused) return { error: refused, values };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(input.data);
  if (error) {
    return {
      error: errorMessage(error.code),
      values,
      ...(error.code === 'email_not_confirmed' && { unconfirmed: input.data.email }),
    };
  }
  redirect(pathOf(nextOf(form)));
}

export async function signUp(_state: EmailFormState, form: FormData): Promise<EmailFormState> {
  const values = { email: text(form, 'email') };
  const input = signUpSchema.safeParse({ ...values, password: text(form, 'password') });
  if (!input.success) {
    return { fields: fieldErrors(input.error, { password: NEW_PASSWORD_HINT }), values };
  }

  const refused = await countAttempt('email', input.data.email);
  if (refused) return { error: refused, values };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...input.data,
    options: { emailRedirectTo: nextOf(form).toString() },
  });
  if (error && error.code !== 'over_email_send_rate_limit') {
    return { error: errorMessage(error.code), values };
  }
  // How Supabase marks an address that already has a confirmed account. It sends
  // no email then, so saying it is the only way not to leave people waiting.
  if (data.user?.identities?.length === 0) return { existing: input.data.email };
  return { sentTo: input.data.email };
}

export async function resendConfirmation(
  _state: EmailFormState,
  form: FormData,
): Promise<EmailFormState> {
  const email = emailSchema.safeParse(text(form, 'email'));
  if (!email.success) return { error: errorMessage(undefined) };

  const refused = await countAttempt('email', email.data);
  if (refused) return { error: refused };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.data,
    options: { emailRedirectTo: nextOf(form).toString() },
  });
  return error ? { error: errorMessage(error.code) } : { sentTo: email.data };
}

export async function requestPasswordReset(
  _state: EmailFormState,
  form: FormData,
): Promise<EmailFormState> {
  const values = { email: text(form, 'email') };
  const input = signInSchema.pick({ email: true }).safeParse(values);
  if (!input.success) return { fields: fieldErrors(input.error), values };
  const { email } = input.data;
  // The same answer as for everyone, but nothing is sent.
  if (email.endsWith(`@${DEMO_EMAIL_DOMAIN}`)) return { sentTo: email };

  const refused = await countAttempt('email', email);
  if (refused) return { error: refused, values };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  // This limit only exists for real accounts, so showing it would reveal one.
  if (error && error.code !== 'over_email_send_rate_limit') {
    return { error: errorMessage(error.code), values };
  }
  return { sentTo: email };
}

/** The link and the new password in one step: being signed in is not enough. */
export async function resetPassword(_state: FormState, form: FormData): Promise<FormState> {
  const password = newPasswordSchema.safeParse(text(form, 'password'));
  // Checked first, because the link works only once.
  if (!password.success) return { fields: { password: NEW_PASSWORD_HINT } };

  const supabase = await createClient();
  const link = await supabase.auth.verifyOtp({
    type: 'recovery',
    token_hash: text(form, 'token_hash'),
  });
  if (link.error) return { error: errorMessage(link.error.code) };

  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error && error.code !== 'same_password') return { error: errorMessage(error.code) };
  await supabase.auth.signOut({ scope: 'others' });
  redirect(START_PAGE);
}

export async function confirmEmail(_state: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    type: 'email',
    token_hash: text(form, 'token_hash'),
  });
  if (error) return { error: errorMessage(error.code) };
  redirect(pathOf(nextOf(form)));
}
