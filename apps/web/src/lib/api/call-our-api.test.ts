import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { manageApi } from './public-api';

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/server-env', () => ({ getEnv: () => ({ API_URL: 'http://api.test' }) }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('never logs the token of a booking link, also when the API is down', async () => {
  const written: unknown[] = [];
  vi.spyOn(console, 'error').mockImplementation((...values) => void written.push(...values));
  const fetching = vi.fn().mockRejectedValue(new TypeError('fetch failed: secret-token'));
  vi.stubGlobal('fetch', fetching);
  const call = manageApi('secret-token', '/cancel', { method: 'POST', response: z.undefined() });
  await expect(call).rejects.toMatchObject({ code: 'API_UNAVAILABLE' });
  expect(fetching.mock.calls[0]?.[0]).toBe(
    'http://api.test/public/appointments/secret-token/cancel',
  );
  expect(JSON.stringify(written)).toContain('/public/appointments/:token');
  expect(JSON.stringify(written)).not.toContain('secret-token');
});
