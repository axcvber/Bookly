import { randomUUID } from 'node:crypto';
import { openTestDatabase } from '@bookly/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createBusiness, listBusinesses } from '../src/index.js';

const { db, createUser, cleanUp } = openTestDatabase();
const as = (id: string) => ({ id, email: 'Owner@Bookly.test' });
let userId: string;
let otherId: string;

// Unique, so that parallel test files do not compete for the same slug.
const name = `Salon ${randomUUID().slice(0, 8)}`;
const input = { name, timezone: 'Europe/Copenhagen', currency: 'EUR' };

beforeAll(async () => {
  userId = await createUser();
  otherId = await createUser();
});
afterAll(() => cleanUp([userId, otherId]));

it('creates the business, its owner and an audit entry', async () => {
  const business = await createBusiness(db, as(userId), input);
  expect(business).toEqual({
    ...input,
    id: business.id,
    slug: business.slug,
    logoKey: null,
    role: 'owner',
  });

  const saved = await db.withTenant(business.id, async (tx) => ({
    members: await tx.membership.findMany({ select: { userId: true, email: true, role: true } }),
    audit: await tx.auditLogEntry.findMany({ select: { actor: true, action: true } }),
  }));
  expect(saved).toEqual({
    members: [{ userId, email: 'owner@bookly.test', role: 'owner' }],
    audit: [{ actor: `user:${userId}`, action: 'business.created' }],
  });
});

it('gives businesses with the same name different addresses, even in parallel', async () => {
  const same = { ...input, name: `Same ${randomUUID().slice(0, 8)}` };
  const created = await Promise.all([1, 2, 3, 4].map(() => createBusiness(db, as(userId), same)));
  expect(new Set(created.map(({ slug }) => slug)).size).toBe(4);
});

it('saves nothing when a part fails', async () => {
  const orphan = { ...input, name: `Orphan ${randomUUID().slice(0, 8)}` };
  // This user does not exist, so the membership is refused after the business.
  await expect(createBusiness(db, as(randomUUID()), orphan)).rejects.toThrow();
  const slug = orphan.name.toLowerCase().replace(' ', '-');
  expect(await db.findTenantIdBySlug(slug)).toBeNull();
});

it('lists only the businesses of the user', async () => {
  const theirs = await createBusiness(db, as(otherId), input);
  expect(await listBusinesses(db, otherId)).toEqual([theirs]);
  expect((await listBusinesses(db, userId)).map(({ id }) => id)).not.toContain(theirs.id);
});
