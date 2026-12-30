import { randomUUID } from 'node:crypto';
import type { StripeEventRef } from '@bookly/db';
import { loadTestEnv, openTestDatabase, testEnv } from '@bookly/db/testing';
import { PROCESS_STRIPE_EVENT, STRIPE_EVENTS_QUEUE } from '@bookly/shared';
import { Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Queue, type Job } from 'bullmq';
import { DatabaseModule } from '../database/database.module.js';
import { QueuesModule } from '../queues/queues.module.js';
import type { StripeHandler } from './handlers.js';
import { StripeModule } from './stripe.module.js';
import { StripeProcessor } from './stripe.processor.js';
import { StripeService } from './stripe.service.js';

loadTestEnv();
const { db, stripeEvents, cleanUp } = openTestDatabase();
const ids: string[] = [];
afterAll(async () => {
  await stripeEvents.remove(ids);
  await cleanUp([]);
});
afterEach(() => vi.restoreAllMocks());

// Far away, so that a worker on the same database leaves these alone.
const now = new Date('2098-06-02T08:00:00Z');
const TYPE = 'v1.account.updated';

async function saveEvent(change: Partial<StripeEventRef> = {}): Promise<StripeEventRef> {
  const id = `evt_test_${randomUUID().replaceAll('-', '')}`;
  ids.push(id);
  const event = { id, source: 'connect' as const, type: TYPE, accountId: 'acct_1', objectId: null };
  await db.saveStripeEvent({ ...event, ...change }, now);
  return { ...event, ...change };
}
const statusOf = async (id: string) => (await stripeEvents.find(id))?.status;

/** Knows one type, and only for Connect. */
const serviceWith = (handler: StripeHandler, database = db) =>
  new StripeService(database, { connect: new Map([[TYPE, handler]]), billing: new Map() });

it('gives each event to the handler for its source and type, and ignores the others', async () => {
  const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const known = await saveEvent();
  const others = [await saveEvent({ type: 'v1.other' }), await saveEvent({ source: 'billing' })];
  const handler = vi.fn<StripeHandler>(() => Promise.resolve());
  const service = serviceWith(handler);
  // Twice, as when a job and the check every minute meet.
  await Promise.all([known.id, known.id].map((id) => service.process(id, () => now)));
  for (const { id } of others) await service.process(id, () => now);
  expect(handler.mock.calls).toEqual([[{ ...known, attempt: 1 }]]);
  expect(await statusOf(known.id)).toBe('processed');
  expect(await Promise.all(others.map(({ id }) => statusOf(id)))).toEqual(['ignored', 'ignored']);
  expect(log).toHaveBeenCalledWith(`The event ${known.id} (${TYPE}) was processed`);
});

it('goes on after one that fails, and logs only its ID, type and a code', async () => {
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const [bad, good] = [await saveEvent(), await saveEvent()];
  // Only ours: others in this database may be due by then.
  const own = { ...db, findDueStripeEvents: () => Promise.resolve([bad.id, good.id]) };
  const service = serviceWith(({ id }) => {
    return id === bad.id ? Promise.reject(new Error('freja@bookly.test')) : Promise.resolve();
  }, own);
  await service.processDue(() => now);
  expect(await stripeEvents.find(bad.id)).toMatchObject({ status: 'pending', errorCode: 'Error' });
  expect(await statusOf(good.id)).toBe('processed');
  expect(warn.mock.calls).toEqual([
    [`The event ${bad.id} (${TYPE}) failed and is tried again: Error`],
  ]);
});

it('says when it gives up', async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const { id } = await saveEvent();
  const service = serviceWith(() => Promise.reject(new Error('no')));
  for (let day = 0; day < 6; day++) {
    await service.process(id, () => new Date(now.getTime() + day * 86_400_000));
  }
  expect(await statusOf(id)).toBe('failed');
  expect(error.mock.calls).toEqual([[`The event ${id} (${TYPE}) failed for good: Error`]]);
});

it('runs both jobs, checks their data and looks for events every minute', async () => {
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const REDIS_URL = 'redis://localhost:6379';
  const service = {
    process: vi.fn(() => Promise.resolve()),
    processDue: vi.fn(() => Promise.resolve()),
  };
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ...{ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true },
        load: [
          () => ({
            ...{ REDIS_URL, DATABASE_URL: testEnv('DATABASE_URL') },
            STRIPE_SECRET_KEY: 'sk_test_not_a_real_key',
          }),
        ],
      }),
      ...[DatabaseModule, QueuesModule, StripeModule],
    ],
  })
    .overrideProvider(StripeService)
    .useValue(service)
    .compile();
  const worker = await module.init();
  const queue = new Queue(STRIPE_EVENTS_QUEUE, { connection: { url: REDIS_URL } });
  try {
    const run = (name: string, data: unknown) =>
      worker.get(StripeProcessor).process({ name, data } as Job);
    await run(PROCESS_STRIPE_EVENT, { eventId: 'evt_1' });
    expect(service.process).toHaveBeenCalledWith('evt_1', expect.any(Function));
    await expect(run(PROCESS_STRIPE_EVENT, { eventId: 'not an id' })).rejects.toThrow();
    await run('process-due', {});
    expect(service.processDue).toHaveBeenCalled();
    await expect(run('other', {})).rejects.toThrow('Unknown job');
    expect(await queue.getJobSchedulers()).toMatchObject([{ key: 'process-due', every: 60_000 }]);
  } finally {
    await Promise.all([worker.close(), queue.close()]);
  }
});
