import { appDatabaseUrlSchema, httpUrlSchema, parseEnv, type EnvSource } from '@bookly/shared';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: appDatabaseUrlSchema,
  // What the API itself must never have: these two can delete everything.
  MIGRATION_DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  JWT_SECRET: z.string(),
  // The same as in the API, so that the links to manage a booking work.
  BOOKING_LINK_SECRET: z.string().min(32),
  SUPABASE_URL: httpUrlSchema,
  // Only the local gateway asks for it.
  SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  WEB_URL: httpUrlSchema,
  // FilesService reads these itself.
  S3_ENDPOINT: httpUrlSchema,
  S3_REGION: z.string(),
  S3_BUCKET: z.string(),
  S3_ACCESS_KEY_ID: z.string(),
  S3_SECRET_ACCESS_KEY: z.string(),
  FILES_URL: httpUrlSchema,
});
export type DemoEnv = z.output<typeof envSchema>;

export const validateDemoEnv = (source: EnvSource): DemoEnv => parseEnv(envSchema, source);
