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
  DATABASE_URL: appDatabaseUrlSchema,
  REDIS_URL: redisUrlSchema,
  SUPABASE_URL: httpUrlSchema,
});

export type Env = z.output<typeof envSchema>;

export const validateEnv = (source: EnvSource): Env => parseEnv(envSchema, source);
