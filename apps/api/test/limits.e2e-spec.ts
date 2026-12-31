import { randomInt, randomUUID } from 'node:crypto';
import { testEnv } from '@bookly/db/testing';
import type { BusinessResponse, ErrorResponse } from '@bookly/shared';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { RateLimitedError } from '../src/limits/errors.js';
import { authLimits, visitorLimits, type Counter } from '../src/limits/limits.js';
import { LimitsService } from '../src/limits/limits.service.js';
import { startApi, type HttpMethod, type TestApi } from './api.js';

let api: TestApi;
let redis: Redis;
let slug: string;
beforeAll(async () => {
  api = await startApi();
  redis = new Redis(testEnv('REDIS_URL'));
  const owner = await api.signUp();
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Limits', timezone: 'UTC', currency: 'EUR' });
  slug = (created.body as BusinessResponse).slug;
});
afterAll(async () => {
  redis.disconnect();
  await api.stop();
});

/** Nobody else in these tests, and not a real person: this network is reserved. */
const newVisitor = () =>
  `2001:db8:${randomInt(65536).toString(16)}:${randomInt(65536).toString(16)}::1`;
const send = (visitor: string, method: HttpMethod, path: string, body?: object) => {
  const call = api.call(method, path).set('x-visitor-address', visitor);
  return body ? call.send(body) : call;
};
/** How many of these requests were answered before the limit. */
async function passed(count: number, request: () => ReturnType<typeof send>) {
  const answers = await Promise.all(Array.from({ length: count }, () => request()));
  return answers.filter(({ status }) => status !== 429).length;
}

describe('public routes', () => {
  it.each<[keyof typeof visitorLimits, HttpMethod, () => string]>([
    ['page', 'get', () => `/public/businesses/${slug}`],
    ['page', 'get', () => '/public/appointments/x'],
    ['times', 'get', () => `/public/businesses/${slug}/availability`],
    ['times', 'get', () => '/public/appointments/x/availability'],
    ['book', 'post', () => `/public/businesses/${slug}/appointments`],
    ['pay', 'get', () => `/public/businesses/${slug}/payments/x`],
    ['change', 'post', () => `/public/businesses/${slug}/payments/x/release`],
    ['change', 'post', () => '/public/appointments/x/move'],
    ['change', 'post', () => '/public/appointments/x/cancel'],
  ])('has the limit "%s": %s %s', async (name, method, path) => {
    const visitor = newVisitor();
    const { max, seconds } = visitorLimits[name][0]!;
    // All at once: none may slip through between counting and checking.
    expect(await passed(max + 5, () => send(visitor, method, path()))).toBe(max);

    const refused = await send(visitor, method, path());
    expect(refused.status).toBe(429);
    const { code, retryAfterSec = 0 } = refused.body as ErrorResponse;
    expect(code).toBe('RATE_LIMITED');
    expect(retryAfterSec).toBeGreaterThan(seconds - 30);
    expect(retryAfterSec).toBeLessThanOrEqual(seconds);
    expect(refused.headers['retry-after']).toBe(String(retryAfterSec));
    // Another address of the same network is the same person, another network is not.
    expect((await send(visitor.replace('::1', '::2'), method, path())).status).toBe(429);
    expect((await send(newVisitor(), method, path())).status).not.toBe(429);
  });

  it('does not treat everyone as one person when the address is private', async () => {
    const path = `/public/businesses/${slug}/appointments`;
    for (let time = 0; time < 20; time++) {
      // The answer to the empty booking itself.
      expect((await send('172.18.0.1', 'post', path, {})).status).toBe(400);
    }
  });
});

describe('attempts to sign in or to send an email', () => {
  const attempt = (visitor: string, kind: string, email: string) =>
    send(visitor, 'post', '/public/auth-attempts', { kind, email });
  const newEmail = () => `${randomUUID()}@bookly.test`;

  it('limits one visitor for one email, but never locks out its owner', async () => {
    const [visitor, email] = [newVisitor(), newEmail()];
    const { max } = authLimits.signIn.visitorAndEmail;
    expect(await passed(max + 3, () => attempt(visitor, 'sign-in', email))).toBe(max);
    expect((await attempt(visitor, 'sign-in', email.toUpperCase())).status).toBe(429);
    expect((await attempt(visitor, 'sign-in', newEmail())).status).toBe(204);
    expect((await attempt(newVisitor(), 'sign-in', email)).status).toBe(204);
  });

  it('limits one visitor who tries many emails', async () => {
    const visitor = newVisitor();
    const { max } = authLimits.signIn.visitor;
    expect(await passed(max + 5, () => attempt(visitor, 'sign-in', newEmail()))).toBe(max);
  });

  it('limits emails to one address from everywhere, and from one visitor', async () => {
    const email = newEmail();
    const perEmail = authLimits.email.email.max;
    expect(await passed(perEmail + 3, () => attempt(newVisitor(), 'email', email))).toBe(perEmail);
    // Also without knowing the visitor.
    expect((await attempt('10.0.0.1', 'email', email)).status).toBe(429);
    const visitor = newVisitor();
    const { max } = authLimits.email.visitor;
    expect(await passed(max + 3, () => attempt(visitor, 'email', newEmail()))).toBe(max);
  });

  it('refuses input that is not valid', async () => {
    for (const body of [{}, { kind: 'x', email: newEmail() }, { kind: 'sign-in', email: 'x' }]) {
      const response = await send(newVisitor(), 'post', '/public/auth-attempts', body);
      expect(response.status).toBe(400);
    }
  });

  it('keeps no address and no email in Redis, and forgets the rest', async () => {
    const [visitor, email] = [newVisitor(), newEmail()];
    const before = new Set(await redis.keys('limit:*'));
    await attempt(visitor, 'email', email);
    const keys = (await redis.keys('limit:*')).filter((key) => !before.has(key));
    expect(keys.length).toBeGreaterThanOrEqual(2);
    expect(keys.join()).not.toMatch(/2001|@/);
    for (const key of keys) expect(await redis.pttl(key)).toBeGreaterThan(0);
  });
});

describe('the counter', () => {
  const service = (url = testEnv('REDIS_URL')) =>
    new LimitsService(
      new ConfigService({ REDIS_URL: url, BOOKING_LINK_SECRET: testEnv('BOOKING_LINK_SECRET') }),
    );
  const counter = (changes: Partial<Counter> = {}): Counter => ({
    ...{ name: 'test', who: randomUUID(), max: 1, seconds: 1 },
    ...changes,
  });

  it('starts again after its time, also for someone who never stopped trying', async () => {
    const limits = service();
    await limits.onModuleInit();
    const one = counter();
    await limits.count([one]);
    await expect(limits.count([one])).rejects.toThrow(RateLimitedError);
    await new Promise((resolve) => setTimeout(resolve, 600));
    await expect(limits.count([one])).rejects.toThrow(RateLimitedError);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await limits.count([one]);
    limits.onModuleDestroy();
  });

  it('says the longest time when several limits are reached', async () => {
    const limits = service();
    await limits.onModuleInit();
    const counters = [counter({ seconds: 100 }), counter({ seconds: 5000 }), counter({ max: 9 })];
    await limits.count(counters);
    const error = await limits.count(counters).catch((problem: unknown) => problem);
    expect((error as RateLimitedError).retryAfterSec).toBeGreaterThan(4990);
    limits.onModuleDestroy();
  });

  it('lets everyone through when Redis is down, without waiting long', async () => {
    const limits = service('redis://localhost:1');
    await limits.onModuleInit();
    const startedAt = Date.now();
    const one = counter();
    for (let time = 0; time < 5; time++) await limits.count([one]);
    expect(Date.now() - startedAt).toBeLessThan(1000);
    limits.onModuleDestroy();
  });
});
