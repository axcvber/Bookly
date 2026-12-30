import { randomUUID } from 'node:crypto';
import { createDatabase } from '@bookly/db';
import { openTestDatabase, testEnv } from '@bookly/db/testing';
import { STRIPE_EVENTS_QUEUE, type StripeEventJob } from '@bookly/shared';
import { getQueueToken } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { Stripe } from 'stripe';
import { AppModule } from '../src/app.module.js';
import { AppLogger } from '../src/logging/app-logger.js';
import { StripeService } from '../src/stripe/stripe.service.js';
import { startApi, type TestApi } from './api.js';

const secrets = {
  connect: testEnv('STRIPE_CONNECT_WEBHOOK_SECRET'),
  billing: testEnv('STRIPE_BILLING_WEBHOOK_SECRET'),
};
type Source = keyof typeof secrets;

let api: TestApi;
let written = '';
const database = openTestDatabase();
const ids: string[] = [];
beforeAll(async () => {
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, 'write').mockImplementation((chunk) => {
      written += String(chunk);
      return true;
    });
  }
  api = await startApi({ logger: new AppLogger({ json: true }) });
});
afterAll(async () => {
  await api.stop();
  await database.stripeEvents.remove(ids);
  await database.cleanUp([]);
  vi.restoreAllMocks();
});

const SECRET = 'freja@example.com';
function newEvent() {
  const id = `evt_test_${randomUUID().replaceAll('-', '')}`;
  ids.push(id);
  return {
    ...{ id, object: 'v2.core.event', type: 'v1.account.updated', livemode: false },
    ...{ created: '2026-12-30T10:00:00.000Z', context: 'acct_1', reason: null },
    related_object: { id: 'acct_1', type: 'account', url: '/v1/accounts/acct_1' },
    // Not part of such an event. It must not be stored or logged.
    note: SECRET,
  };
}
const sign = (payload: string, secret: string, timestamp?: number) =>
  Stripe.webhooks.generateTestHeaderString({ payload, secret, ...(timestamp && { timestamp }) });
const send = (source: Source, payload: string, signature?: string) => {
  const call = api
    .call('post', `/webhooks/stripe/${source}`)
    .set('content-type', 'application/json; charset=utf-8');
  return (signature ? call.set('stripe-signature', signature) : call).send(payload);
};
const refused = { code: 'WEBHOOK_NOT_VALID', message: 'This webhook is not valid.' };

it.each<Source>(['connect', 'billing'])('stores a signed event for %s once', async (source) => {
  const event = newEvent();
  // Not how JSON.stringify would write it: the signature is about the exact text.
  const payload = JSON.stringify(event, null, 3);
  const responses = await Promise.all(
    Array.from({ length: 5 }, () => send(source, payload, sign(payload, secrets[source]))),
  );
  for (const { status, body } of responses) {
    expect({ status, body: body as unknown }).toEqual({ status: 200, body: { received: true } });
  }
  expect(await database.stripeEvents.find(event.id)).toMatchObject({
    ...{ id: event.id, source, type: event.type, accountId: 'acct_1', objectId: 'acct_1' },
  });
});

it('accepts an event without an account and without an object', async () => {
  const event = { ...newEvent(), context: null, related_object: null };
  const payload = JSON.stringify(event);
  expect((await send('billing', payload, sign(payload, secrets.billing))).status).toBe(200);
  expect(await database.stripeEvents.find(event.id)).toMatchObject({
    ...{ accountId: null, objectId: null },
  });
});

const old = () => Math.floor(Date.now() / 1000) - 6 * 60;
it.each<[string, (payload: string) => string | undefined]>([
  ['no signature', () => undefined],
  ['nonsense as the signature', () => 'x'],
  ['another secret', (payload) => sign(payload, `whsec_${'x'.repeat(32)}`)],
  ['the secret of the other address', (payload) => sign(payload, secrets.billing)],
  ['an old signature', (payload) => sign(payload, secrets.connect, old())],
  ['the signature of another text', (payload) => sign(`${payload} `, secrets.connect)],
])('refuses an event with %s', async (_, signatureOf) => {
  const event = newEvent();
  const payload = JSON.stringify(event);
  const response = await send('connect', payload, signatureOf(payload));
  expect(response.status).toBe(400);
  expect(response.body).toEqual(refused);
  expect(await database.stripeEvents.find(event.id)).toBeNull();
});

it('refuses signed content that is not a thin event, and says why in the log', async () => {
  const cases = [
    { ...newEvent(), object: 'event' },
    { ...newEvent(), type: SECRET },
    { ...newEvent(), context: SECRET },
    [],
  ];
  for (const event of cases) {
    const payload = JSON.stringify(event);
    const response = await send('connect', payload, sign(payload, secrets.connect));
    expect(response.status).toBe(400);
    expect(response.body).toEqual(refused);
  }
  expect(written).toContain('Refused a webhook for connect: the payload format in Stripe must be');
  expect(written).toContain('Refused a webhook for connect: the event has another form');
});

it('never logs the content, the signature or a secret', () => {
  expect(written).toContain('POST /webhooks/stripe/connect 400');
  for (const text of [SECRET, 'v1=', secrets.connect, secrets.billing]) {
    expect(written.includes(text), text.slice(0, 6)).toBe(false);
  }
});

it('really adds a job for the worker', async () => {
  const queue = api.app.get<Queue<StripeEventJob>>(getQueueToken(STRIPE_EVENTS_QUEUE));
  const add = vi.spyOn(queue, 'add');
  const event = newEvent();
  const payload = JSON.stringify(event);
  expect((await send('connect', payload, sign(payload, secrets.connect))).status).toBe(200);
  expect(add.mock.calls).toEqual([['process', { eventId: event.id }]]);
  // Not only asked for: Redis has given it an ID.
  expect(add.mock.settledResults).toMatchObject([
    { type: 'fulfilled', value: { id: expect.any(String) as string } },
  ]);
});

describe('the service', () => {
  const receive = (service: StripeService) => {
    const event = newEvent();
    const payload = JSON.stringify(event);
    const signature = sign(payload, secrets.connect);
    return { event, answer: service.receive('connect', Buffer.from(payload), signature) };
  };
  const config = new ConfigService({
    ...{ STRIPE_CONNECT_WEBHOOK_SECRET: secrets.connect },
    ...{ STRIPE_BILLING_WEBHOOK_SECRET: secrets.billing },
  }) as ConstructorParameters<typeof StripeService>[2];

  it('adds one job, only for a new event', async () => {
    const add = vi.fn(() => Promise.resolve());
    const queue = { on: () => undefined, add } as unknown as Queue<StripeEventJob>;
    const service = new StripeService(database.db, queue, config);
    const { event, answer } = receive(service);
    await answer;
    const payload = JSON.stringify(event);
    await service.receive('connect', Buffer.from(payload), sign(payload, secrets.connect));
    expect(add.mock.calls).toEqual([['process', { eventId: event.id }]]);
  });

  it('throws when the database is down, so that Stripe sends the event again', async () => {
    const down = createDatabase({ url: 'postgresql://bookly_app:x@localhost:1/postgres' });
    const add = vi.fn();
    const queue = { on: () => undefined, add } as unknown as Queue<StripeEventJob>;
    await expect(receive(new StripeService(down, queue, config)).answer).rejects.toThrow();
    expect(add).not.toHaveBeenCalled();
    await down.disconnect();
  });

  it('stores the event when Redis is down, without waiting long', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const env = (name: string) => (name === 'REDIS_URL' ? 'redis://localhost:1' : testEnv(name));
    // The whole app, because it also has to start.
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue({ get: env })
      .compile();
    const app = await module.createNestApplication({ rawBody: true, logger: false }).init();
    const startedAt = Date.now();
    const { event, answer } = receive(app.get(StripeService));
    expect(await answer).toEqual({ received: true });
    expect(Date.now() - startedAt).toBeLessThan(1000);
    expect(await database.stripeEvents.find(event.id)).toMatchObject({ status: 'pending' });
    expect(error).toHaveBeenCalledWith(
      `Redis does not answer, so the event ${event.id} waits for a minute`,
    );
    expect(app.get(getQueueToken(STRIPE_EVENTS_QUEUE))).toBeDefined();
    await app.close();
  });
});
