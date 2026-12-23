import { z } from 'zod';
import { memberRoleSchema } from './common.js';

function isTimeZone(value: string): boolean {
  // Intl also accepts offsets such as +02:00, which ignore daylight saving.
  if (value !== 'UTC' && !value.includes('/')) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const currencies = new Set(Intl.supportedValuesOf('currency'));

export const createBusinessSchema = z.object({
  name: z.string().trim().min(1).max(100),
  timezone: z
    .string()
    .refine(isTimeZone, 'must be an IANA time zone, such as Europe/Copenhagen')
    .meta({ example: 'Europe/Copenhagen' }),
  currency: z
    .string()
    .refine((value) => currencies.has(value), 'must be an ISO 4217 code, such as EUR')
    .meta({ example: 'EUR' }),
});
export type CreateBusinessInput = z.output<typeof createBusinessSchema>;

export const businessResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  timezone: z.string(),
  currency: z.string(),
  /** The signed-in user's role in it. */
  role: memberRoleSchema,
});
export type BusinessResponse = z.output<typeof businessResponseSchema>;

export const meResponseSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  businesses: z.array(businessResponseSchema),
});
export type MeResponse = z.output<typeof meResponseSchema>;
