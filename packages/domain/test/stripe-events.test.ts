import { randomUUID } from 'node:crypto';
import { openTestDatabase } from '@bookly/db/testing';
import { afterAll, expect, it } from 'vitest';
import { claimStripeEvent, finishStripeEvent } from '../src/index.js';

const { db, stripeEvents, cleanUp } = openTestDatabase();
const ids: string[] = [];
afterAll(async () => {
  await stripeEvents.remove(ids);
  await cleanUp([]);
});

// Far away, so that a worker on the same database leaves these alone.
const start = new Date('2098-06-02T08:00:00Z');
const after = (minutes: number) => new Date(start.getTime() + minutes * 60_000);

async function saveEvent() {
  const id = `evt_test_${randomUUID().replaceAll('-', '')}`;
  ids.push(id);
  const event = { id, source: 'billing', type: 'v1.x', accountId: null, objectId: null } as const;
  await db.saveStripeEvent(event, start);
  return event;
}

it('tries again after 1, 5, 30, 120 and 360 minutes, and then gives up', async () => {
  const { id } = await saveEvent();
  let minute = 0;
  for (const wait of [1, 5, 30, 120, 360]) {
    const claimed = await claimStripeEvent(db, id, after(minute));
    const error = { outcome: 'error', code: 'TypeError x' } as const;
    expect(await finishStripeEvent(db, claimed!, error, after(minute))).toBe('pending');
    expect(await claimStripeEvent(db, id, after(minute + wait - 0.1))).toBeNull();
    minute += wait;
  }
  const last = await claimStripeEvent(db, id, after(minute));
  const error = { outcome: 'error', code: 'StripeError freja@bookly.test' } as const;
  expect(await finishStripeEvent(db, last!, error, after(minute))).toBe('failed');
  expect(await stripeEvents.find(id)).toMatchObject({
    ...{ status: 'failed', attempts: 6, errorCode: 'StripeError_freja_bookly_test' },
  });
  expect(await claimStripeEvent(db, id, after(100_000))).toBeNull();
});

it('gives up on an event that stops the worker every time', async () => {
  const { id } = await saveEvent();
  for (let attempt = 1; attempt <= 6; attempt++) {
    expect(await claimStripeEvent(db, id, after(attempt * 5))).toMatchObject({ attempt });
  }
  expect(await claimStripeEvent(db, id, after(100))).toBeNull();
  expect(await stripeEvents.find(id)).toMatchObject({
    ...{ status: 'failed', errorCode: 'NEVER_FINISHED' },
  });
});

it.each(['processed', 'ignored'] as const)('ends as %s', async (outcome) => {
  const event = await saveEvent();
  const claimed = await claimStripeEvent(db, event.id, start);
  expect(claimed).toEqual({ ...event, attempt: 1 });
  expect(await finishStripeEvent(db, claimed!, { outcome }, after(1))).toBe(outcome);
  expect(await stripeEvents.find(event.id)).toMatchObject({
    ...{ status: outcome, processedAt: after(1), errorCode: null },
  });
  // Someone who comes too late.
  const late = { outcome: 'error', code: 'X' } as const;
  expect(await finishStripeEvent(db, claimed!, late, after(2))).toBeNull();
});
