import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import type { StripeEventRef } from '../src/index.js';
import { app, db, disconnect, migrator } from './clients.js';

// Far away, so that a worker on the same database leaves these alone.
const now = new Date('2098-06-02T08:00:00Z');
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

const ids: string[] = [];
function newEvent(): StripeEventRef {
  const id = `evt_test_${randomUUID().replaceAll('-', '')}`;
  ids.push(id);
  return { id, source: 'connect', type: 'v1.x', accountId: 'acct_1', objectId: 'pi_1' };
}
const find = (id: string) => migrator.stripeEvent.findUniqueOrThrow({ where: { id } });

afterAll(async () => {
  await migrator.stripeEvent.deleteMany({ where: { id: { in: ids } } });
  await disconnect();
});

it('saves an event once, also when it arrives many times at the same moment', async () => {
  const event = newEvent();
  const isNew = await Promise.all(Array.from({ length: 10 }, () => db.saveStripeEvent(event, now)));
  expect(isNew.filter(Boolean)).toHaveLength(1);
  expect(await db.saveStripeEvent(event, later(1))).toBe(false);
  expect(await find(event.id)).toMatchObject({
    ...{ ...event, status: 'pending', attempts: 0, nextAttemptAt: now, processedAt: null },
  });
});

it('gives an event to one worker only', async () => {
  const event = newEvent();
  await db.saveStripeEvent(event, now);
  const claims = await Promise.all(
    Array.from({ length: 10 }, () => db.claimStripeEvent(event.id, now, later(5))),
  );
  expect(claims.filter((claim) => claim !== null)).toEqual([{ ...event, attempt: 1 }]);
});

it('gives it to another worker after a crash, and then ignores the first one', async () => {
  const event = newEvent();
  await db.saveStripeEvent(event, now);
  await db.claimStripeEvent(event.id, now, later(5));
  expect(await db.claimStripeEvent(event.id, later(4), later(9))).toBeNull();
  expect(await db.claimStripeEvent(event.id, later(5), later(10))).toMatchObject({ attempt: 2 });
  const failed = { status: 'failed', errorCode: 'LATE' } as const;
  expect(await db.finishStripeEvent({ id: event.id, attempt: 1 }, failed)).toBe(false);
  const processed = { status: 'processed', processedAt: later(6) } as const;
  expect(await db.finishStripeEvent({ id: event.id, attempt: 2 }, processed)).toBe(true);
  expect(await db.claimStripeEvent(event.id, later(60), later(65))).toBeNull();
  expect(await find(event.id)).toMatchObject({ ...processed, errorCode: null });
});

it('starts again when Stripe resends an event that failed, but not one that is done', async () => {
  const [failed, done] = [newEvent(), newEvent()];
  for (const { id, ...event } of [failed, done]) {
    await db.saveStripeEvent({ id, ...event }, now);
    await db.claimStripeEvent(id, now, later(5));
  }
  await db.finishStripeEvent({ id: failed.id, attempt: 1 }, { status: 'failed', errorCode: 'X' });
  await db.finishStripeEvent({ id: done.id, attempt: 1 }, { status: 'ignored', processedAt: now });
  expect(await db.saveStripeEvent(failed, later(9))).toBe(true);
  expect(await db.saveStripeEvent(done, later(9))).toBe(false);
  expect(await find(failed.id)).toMatchObject({
    ...{ status: 'pending', attempts: 0, errorCode: null, nextAttemptAt: later(9) },
  });
  expect(await find(done.id)).toMatchObject({ status: 'ignored' });
});

it('finds what is due, also what someone left unfinished', async () => {
  const [waiting, crashed, future] = [newEvent(), newEvent(), newEvent()];
  await db.saveStripeEvent(waiting, now);
  await db.saveStripeEvent(crashed, now);
  await db.claimStripeEvent(crashed.id, now, later(5));
  await db.saveStripeEvent(future, later(10));
  const due = async (at: Date) =>
    (await db.findDueStripeEvents(at, 100_000)).filter((id) =>
      [waiting.id, crashed.id, future.id].includes(id),
    );
  expect(await due(later(4))).toEqual([waiting.id]);
  expect(await due(later(5))).toEqual([waiting.id, crashed.id]);
});

it('cannot forget an event, or keep something that is not an ID', async () => {
  const event = newEvent();
  await db.saveStripeEvent(event, now);
  await expect(app.stripeEvent.deleteMany({ where: { id: event.id } })).rejects.toThrow(
    /permission denied/,
  );
  for (const change of [
    { id: 'evt freja' },
    { type: 'Freja' },
    { accountId: 'freja@bookly.test' },
    { objectId: 'freja@bookly.test' },
  ]) {
    await expect(db.saveStripeEvent({ ...newEvent(), ...change }, now)).rejects.toThrow();
  }
});
