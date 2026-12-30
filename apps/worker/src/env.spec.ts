import { validateEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgresql://bookly_app:pw@localhost:5432/postgres',
  REDIS_URL: 'redis://localhost:6379',
  EMAIL_FROM: 'hello@bookly.test',
  RESEND_API_KEY: 're_example',
  WEB_URL: 'http://localhost:3000',
  BOOKING_LINK_SECRET: 'x'.repeat(32),
  FILES_URL: 'http://localhost:8000/files',
  STRIPE_SECRET_KEY: `sk_test_${'x'.repeat(32)}`,
};

describe('validateEnv', () => {
  it('accepts a complete environment', () => {
    expect(validateEnv(valid)).toEqual(valid);
  });

  it('sends with Resend or Mailpit, never with both or none', () => {
    const MAILPIT_URL = 'http://localhost:8025';
    const local = { ...valid, RESEND_API_KEY: undefined };
    expect(validateEnv({ ...local, MAILPIT_URL })).toMatchObject({ MAILPIT_URL });
    expect(() => validateEnv(local)).toThrow('RESEND_API_KEY: is missing');
    expect(() => validateEnv({ ...valid, MAILPIT_URL })).toThrow('set either this or MAILPIT_URL');
  });

  it.each(Object.keys(valid))('rejects a missing %s', (name) => {
    expect(() => validateEnv({ ...valid, [name]: undefined })).toThrow(`${name}: is missing`);
  });

  it('refuses to run as a privileged database user', () => {
    const DATABASE_URL = 'postgresql://postgres:pw@localhost:5432/postgres';
    expect(() => validateEnv({ ...valid, DATABASE_URL })).toThrow('must connect as bookly_app');
  });
});
