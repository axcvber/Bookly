import { z } from 'zod';
import { countryCodes } from '../countries.js';
import { emailSchema, memberRoleSchema } from './common.js';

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

export const currencySchema = z
  .string()
  .refine((value) => currencies.has(value), 'must be an ISO 4217 code, such as EUR')
  .meta({ example: 'EUR' });

export const createBusinessSchema = z.object({
  name: z.string().trim().min(1).max(100),
  timezone: z
    .string()
    .refine(isTimeZone, 'must be an IANA time zone, such as Europe/Copenhagen')
    .meta({ example: 'Europe/Copenhagen' }),
  currency: currencySchema,
});
export type CreateBusinessInput = z.output<typeof createBusinessSchema>;

export const businessResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  timezone: z.string(),
  currency: z.string(),
  logoUrl: z.string().nullable(),
  /** The signed-in user's role in it. */
  role: memberRoleSchema,
});
export type BusinessResponse = z.output<typeof businessResponseSchema>;

/** The last part of the address of the booking page, /b/<slug>. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'may only have letters a to z, digits and single hyphens')
  .meta({ example: 'atelier-nord' });

export const accentColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, 'must look like #005136')
  .meta({ example: '#005136' });

/** A field of a form that is empty, or has only spaces, means that there is no value. */
export const optional = <Schema extends z.ZodType>(schema: Schema) =>
  z.union([
    z
      .string()
      .trim()
      .length(0)
      .transform(() => null),
    z.null(),
    schema,
  ]);

export const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .regex(/^\+?[\d ()./-]*\d[\d ()./-]*$/, 'may only have digits, spaces and + ( ) . / -')
  .refine((value) => value.replace(/\D/g, '').length >= 4, 'is too short');

const countries = new Set(countryCodes);

export const countrySchema = z
  .string()
  .refine((value) => countries.has(value), 'must be an ISO 3166 code, such as DK')
  .meta({ example: 'DK' });

/** The whole profile, as its form sends it. */
export const updateProfileSchema = createBusinessSchema.extend({
  slug: slugSchema,
  accentColor: optional(accentColorSchema),
  address: optional(z.string().trim().max(200)),
  phone: optional(phoneSchema),
  contactEmail: optional(emailSchema),
  country: optional(countrySchema),
});
export type UpdateProfileInput = z.output<typeof updateProfileSchema>;

export const profileResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  timezone: z.string(),
  currency: z.string(),
  /** Null means the default colour. */
  accentColor: z.string().nullable(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  /** Not public. Needed to take payments. */
  country: z.string().nullable(),
  logoUrl: z.string().nullable(),
  coverUrl: z.string().nullable(),
});
export type ProfileResponse = z.output<typeof profileResponseSchema>;

export const imageKindSchema = z.enum(['logo', 'cover']);
export type ImageKind = z.output<typeof imageKindSchema>;

export const imageLimits = {
  /** Fits into a Server Action, which takes up to 1 MB with everything around it. */
  bytes: 900 * 1024,
  /** Longest side in pixels. The browser makes images much smaller than this. */
  side: 4096,
};

export const meResponseSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  businesses: z.array(businessResponseSchema),
});
export type MeResponse = z.output<typeof meResponseSchema>;
