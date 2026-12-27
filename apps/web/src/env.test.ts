import { expect, it } from 'vitest';
import { validateEnv } from './env';

const valid = {
  WEB_URL: 'http://localhost:3000',
  API_URL: 'http://localhost:3001',
  SUPABASE_URL: 'http://localhost:8000',
  SUPABASE_PUBLIC_URL: 'http://localhost:8000',
  REALTIME_URL: 'ws://localhost:8001/realtime/v1',
  FILES_URL: 'http://localhost:8000/files',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
};

it('accepts a complete environment', () => {
  expect(validateEnv(valid)).toEqual(valid);
});

it('rejects a missing variable', () => {
  expect(() => validateEnv({ ...valid, API_URL: undefined })).toThrow('API_URL: is missing');
});

it('rejects the Supabase secret key', () => {
  expect(() => validateEnv({ ...valid, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_example' })).toThrow(
    'must be a publishable key',
  );
});
