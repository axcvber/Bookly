import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, callApi } from './client';

const schema = z.object({ name: z.string() });
const call = () => callApi({ url: 'http://api.test/me', token: 'secret-token', response: schema });
const answer = (status: number, body: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );
const failure = async () => {
  const error: unknown = await call().catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};

afterEach(() => vi.unstubAllGlobals());

it('sends the login token and returns only what the schema knows', async () => {
  answer(200, '{"name":"Maren","extra":1}');
  expect(await call()).toEqual({ name: 'Maren' });
  const [, init] = vi.mocked(fetch).mock.calls[0] ?? [];
  expect(init?.headers).toEqual({ authorization: 'Bearer secret-token' });
});

it('sends a form as it is, so that fetch can add its boundary', async () => {
  answer(200, '{"name":"Maren"}');
  const body = new FormData();
  await callApi({ url: 'http://api.test/x', token: 't', response: schema, method: 'PUT', body });
  const [, init] = vi.mocked(fetch).mock.calls[0] ?? [];
  expect(init?.body).toBe(body);
  expect(init?.headers).toEqual({ authorization: 'Bearer t' });
});

it('passes on the code of our API, but not its text', async () => {
  answer(409, '{"code":"INVITATION_USED","message":"maren@example.com used it"}');
  const error = await failure();
  expect(error).toMatchObject({ code: 'INVITATION_USED', status: 409 });
  expect(String(error)).not.toContain('maren');
});

it.each([
  ['an answer of another shape', 200, '{"title":"x"}', 'UNEXPECTED_ANSWER'],
  ['an error of another shape', 502, '{}', 'UNEXPECTED_ANSWER'],
  ['a page instead of JSON', 502, '<html>', 'API_UNAVAILABLE'],
])('refuses %s', async (_name, status, body, code) => {
  answer(status, body);
  expect(await failure()).toMatchObject({ code });
});

it('reports an API that is down', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
  expect(await failure()).toMatchObject({ code: 'API_UNAVAILABLE' });
});

it('accepts an answer without content', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 204 })),
  );
  const request = { url: 'http://api.test/x', token: 't', method: 'DELETE' } as const;
  expect(await callApi({ ...request, response: z.undefined() })).toBeUndefined();
  await expect(callApi({ ...request, response: schema })).rejects.toMatchObject({
    code: 'UNEXPECTED_ANSWER',
  });
});

it('passes the request ID on', async () => {
  answer(200, '{"name":"Maren"}');
  await callApi({ url: 'http://api.test/me', token: 't', requestId: 'abc', response: schema });
  const [, init] = vi.mocked(fetch).mock.calls[0] ?? [];
  expect(init?.headers).toMatchObject({ 'x-request-id': 'abc' });
});

it('tells a refusal from an API that is broken', () => {
  expect(new ApiError('LAST_OWNER', 409).isUnexpected).toBe(false);
  expect(new ApiError('INTERNAL_ERROR', 500).isUnexpected).toBe(true);
  expect(new ApiError('UNEXPECTED_ANSWER', 200).isUnexpected).toBe(true);
  expect(new ApiError('API_UNAVAILABLE').isUnexpected).toBe(true);
});

it('passes on which appointments a schedule leaves outside, but not in its text', async () => {
  const first = [
    ...[{ startsAt: 'a', endsAt: 'b', service: 'Haircut', customer: 'Freja', staff: 'Maren' }],
  ];
  const overlaps = { count: 1, key: 'k', timezone: 'UTC', first };
  answer(409, JSON.stringify({ code: 'OVERLAPS_APPOINTMENTS', message: 'x', overlaps }));
  const error = await failure();
  expect(error.details.overlaps).toEqual(overlaps);
  expect(String(error) + error.stack).not.toContain('Freja');
});

it('passes on who is asking, and how long to wait', async () => {
  answer(429, '{"code":"RATE_LIMITED","message":"x","retryAfterSec":90}');
  const request = { url: 'http://api.test/x', response: schema, visitor: '203.0.113.7' };
  await expect(callApi(request)).rejects.toMatchObject({ details: { retryAfterSec: 90 } });
  const [, init] = vi.mocked(fetch).mock.calls[0] ?? [];
  expect(init?.headers).toEqual({ 'x-visitor-address': '203.0.113.7' });
});
