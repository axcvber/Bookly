import {
  appDatabaseUrlSchema,
  httpUrlSchema,
  parseEnv,
  redisUrlSchema,
  stripeSecretKeySchema,
  type EnvSource,
} from '@bookly/shared';
import { z } from 'zod';

const envSchema = z
  .object({
    DATABASE_URL: appDatabaseUrlSchema,
    REDIS_URL: redisUrlSchema,
    /** The address that emails come from. The name in front of it is the business. */
    EMAIL_FROM: z.email(),
    /** For the links in emails: where people open the app, and what is in them. */
    WEB_URL: httpUrlSchema,
    BOOKING_LINK_SECRET: z.string().min(32),
    /** Where the logos of businesses are. */
    FILES_URL: httpUrlSchema,
    STRIPE_SECRET_KEY: stripeSecretKeySchema,
    /** Sends real emails. */
    RESEND_API_KEY: z.string().startsWith('re_').optional(),
    /** Only keeps them, for development. */
    MAILPIT_URL: httpUrlSchema.optional(),
  })
  .refine(({ RESEND_API_KEY, MAILPIT_URL }) => !RESEND_API_KEY !== !MAILPIT_URL, {
    path: ['RESEND_API_KEY'],
    message: 'set either this or MAILPIT_URL',
  });

export type Env = z.output<typeof envSchema>;

export const validateEnv = (source: EnvSource): Env => parseEnv(envSchema, source);
