import { validateEnv } from './env.js';

const valid = {
  API_PORT: '3001',
  DATABASE_URL: 'postgresql://bookly_app:pw@localhost:5432/postgres',
  REDIS_URL: 'redis://localhost:6379',
  SUPABASE_URL: 'http://localhost:8000',
  SUPABASE_PUBLIC_URL: 'http://localhost:8000',
  WEB_URL: 'http://localhost:3000',
  S3_ENDPOINT: 'http://localhost:8000/storage/v1/s3',
  S3_REGION: 'local',
  S3_BUCKET: 'bookly',
  S3_ACCESS_KEY_ID: 'id',
  S3_SECRET_ACCESS_KEY: 'secret',
  FILES_URL: 'http://localhost:8000/files',
  BOOKING_LINK_SECRET: 'x'.repeat(32),
  REALTIME_JWT_SECRET: 'x'.repeat(32),
  STRIPE_SECRET_KEY: `sk_test_${'x'.repeat(32)}`,
  STRIPE_CONNECT_WEBHOOK_SECRET: `whsec_${'x'.repeat(32)}`,
  STRIPE_BILLING_WEBHOOK_SECRET: `whsec_${'y'.repeat(32)}`,
};

describe('validateEnv', () => {
  it('accepts a complete environment', () => {
    expect(validateEnv(valid)).toEqual({ ...valid, API_PORT: 3001, API_DOCS: false });
  });

  it.each(Object.keys(valid))('rejects a missing %s', (name) => {
    expect(() => validateEnv({ ...valid, [name]: undefined })).toThrow(`${name}: is missing`);
  });

  it('refuses a key that can move real money, without quoting it', () => {
    const key = `sk_live_${'x'.repeat(32)}`;
    const validate = () => validateEnv({ ...valid, STRIPE_SECRET_KEY: key });
    expect(validate).toThrow('STRIPE_SECRET_KEY: must be a secret key for test mode');
    expect(validate).not.toThrow(key);
  });

  it('refuses an API key of Stripe as the secret of a webhook, without quoting it', () => {
    const key = `sk_test_${'x'.repeat(32)}`;
    const validate = () => validateEnv({ ...valid, STRIPE_BILLING_WEBHOOK_SECRET: key });
    expect(validate).toThrow('STRIPE_BILLING_WEBHOOK_SECRET: must start with whsec_');
    expect(validate).not.toThrow(key);
  });

  it('refuses to run as a privileged database user', () => {
    const DATABASE_URL = 'postgresql://postgres:pw@localhost:5432/postgres';
    expect(() => validateEnv({ ...valid, DATABASE_URL })).toThrow('must connect as bookly_app');
  });
});
