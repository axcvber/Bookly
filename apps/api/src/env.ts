import {
  appDatabaseUrlSchema,
  httpUrlSchema,
  parseEnv,
  portSchema,
  redisUrlSchema,
  stripeSecretKeySchema,
  type EnvSource,
} from '@bookly/shared';
import { z } from 'zod';

// Not an API key, which looks similar and would refuse every event.
const webhookSecretSchema = z.string().regex(/^whsec_\S{16,}$/, 'must start with whsec_');

const envSchema = z.object({
  API_PORT: portSchema,
  // Off unless switched on, so production never shows the docs by accident.
  API_DOCS: z.stringbool('must be true or false').default(false),
  DATABASE_URL: appDatabaseUrlSchema,
  REDIS_URL: redisUrlSchema,
  SUPABASE_URL: httpUrlSchema,
  // The address in the login tokens. In production SUPABASE_URL is a private one.
  SUPABASE_PUBLIC_URL: httpUrlSchema,
  WEB_URL: httpUrlSchema,
  S3_ENDPOINT: httpUrlSchema,
  S3_REGION: z.string(),
  S3_BUCKET: z.string(),
  S3_ACCESS_KEY_ID: z.string(),
  S3_SECRET_ACCESS_KEY: z.string(),
  // Makes the links with which customers manage a booking.
  BOOKING_LINK_SECRET: z.string().min(32),
  // Signs the passes for live updates. Realtime has the same one.
  REALTIME_JWT_SECRET: z.string().min(32),
  STRIPE_SECRET_KEY: stripeSecretKeySchema,
  // Stripe signs its webhooks with these, one for each address.
  STRIPE_CONNECT_WEBHOOK_SECRET: webhookSecretSchema,
  STRIPE_BILLING_WEBHOOK_SECRET: webhookSecretSchema,
  // Where browsers load the files.
  FILES_URL: httpUrlSchema,
});

export type Env = z.output<typeof envSchema>;

export const validateEnv = (source: EnvSource): Env => parseEnv(envSchema, source);
