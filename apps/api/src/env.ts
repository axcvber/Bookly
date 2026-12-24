import {
  appDatabaseUrlSchema,
  httpUrlSchema,
  parseEnv,
  portSchema,
  redisUrlSchema,
  type EnvSource,
} from '@bookly/shared';
import { z } from 'zod';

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
});

export type Env = z.output<typeof envSchema>;

export const validateEnv = (source: EnvSource): Env => parseEnv(envSchema, source);
