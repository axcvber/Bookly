import { z } from 'zod';
import { emailSchema } from './common.js';

/** Supabase Auth has the same lower limit and cannot store more than 72. */
export const newPasswordSchema = z.string().min(8).max(72);

export const signUpSchema = z.object({ email: emailSchema, password: newPasswordSchema });

/** Any password, so that a wrong one gets the same answer whatever its length. */
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1) });

/**
 * Accounts of a demo end in this. Nobody can own a domain that ends in .example,
 * so an email to them always bounces, which harms the address we send from.
 */
export const DEMO_EMAIL_DOMAIN = 'demo.example';

/** What the web app asks the API before it calls Supabase, which sees no visitors. */
export const authAttemptSchema = z.object({
  /** `email` is everything that sends one, such as signing up. */
  kind: z.enum(['sign-in', 'email']),
  email: emailSchema,
});
export type AuthAttemptInput = z.output<typeof authAttemptSchema>;
