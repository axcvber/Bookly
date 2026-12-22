import { appDatabaseUrlSchema, parseEnv, redisUrlSchema, type EnvSource } from '@bookly/shared';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: appDatabaseUrlSchema,
  REDIS_URL: redisUrlSchema,
});

export type Env = z.output<typeof envSchema>;

export const validateEnv = (source: EnvSource): Env => parseEnv(envSchema, source);
