import { z } from 'zod';
import { emailSchema } from './common.js';

/** Supabase Auth has the same lower limit and cannot store more than 72. */
export const newPasswordSchema = z.string().min(8).max(72);

export const signUpSchema = z.object({ email: emailSchema, password: newPasswordSchema });

/** Any password, so that a wrong one gets the same answer whatever its length. */
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1) });
