import { z } from 'zod';

/** Lists the names of bad variables. It never contains their values. */
export class InvalidEnvError extends Error {
  override name = 'InvalidEnvError';
}

export type EnvSource = Record<string, unknown>;

export function parseEnv<Schema extends z.ZodObject>(
  schema: Schema,
  source: EnvSource,
): z.output<Schema> {
  // `KEY=` in an .env file means "not filled in", not "empty string".
  const filled = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = schema.safeParse(filled);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.');
    return `  ${name}: ${filled[name] === undefined ? 'is missing' : issue.message}`;
  });
  throw new InvalidEnvError(
    ['Invalid environment variables:', ...problems, 'See .env.example.'].join('\n'),
  );
}

export const portSchema = z.coerce.number('must be a port number').int().min(1).max(65535);

export const httpUrlSchema = z.url({ protocol: /^https?$/, error: 'must be an http(s) URL' });

export const redisUrlSchema = z.url({ protocol: /^rediss?$/, error: 'must be a redis:// URL' });

/**
 * RLS does not apply to owners and superusers, so the apps may only connect as
 * `bookly_app`. Checking at startup turns a silent tenant leak into a crash.
 */
export const appDatabaseUrlSchema = z
  .url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// URL', abort: true })
  .refine((url) => new URL(url).username === 'bookly_app', 'must connect as bookly_app');

/**
 * Only for test mode, so that no real money can move by mistake. Allow live keys here
 * when Bookly takes real payments.
 */
export const stripeSecretKeySchema = z
  .string()
  .regex(/^(sk|rk)_test_\S{16,}$/, 'must be a secret key for test mode, sk_test_ or rk_test_');

/** For browsers. It cannot do anything secret. */
export const stripePublishableKeySchema = z
  .string()
  .regex(/^pk_test_\S{16,}$/, 'must be a publishable key for test mode, pk_test_');
