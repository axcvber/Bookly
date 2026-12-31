import {
  httpUrlSchema,
  parseEnv,
  stripePublishableKeySchema,
  type EnvSource,
} from '@bookly/shared';
import { z } from 'zod';

const envSchema = z.object({
  WEB_URL: httpUrlSchema,
  API_URL: httpUrlSchema,
  SUPABASE_URL: httpUrlSchema,
  // Where browsers reach Supabase. In production the server uses a private address.
  SUPABASE_PUBLIC_URL: httpUrlSchema,
  // Where browsers listen for changes in the calendar.
  REALTIME_URL: z.url({ protocol: /^wss?$/ }),
  // Where browsers load the images of businesses. Goes into the security policy.
  FILES_URL: httpUrlSchema,
  // For the page where customers pay.
  STRIPE_PUBLISHABLE_KEY: stripePublishableKeySchema,
  // The prefix check stops the secret key from ever reaching the web app.
  SUPABASE_PUBLISHABLE_KEY: z.string().startsWith('sb_publishable_', 'must be a publishable key'),
});

export type Env = z.output<typeof envSchema>;

export const validateEnv = (source: EnvSource): Env => parseEnv(envSchema, source);
