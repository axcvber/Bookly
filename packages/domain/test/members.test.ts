import { randomUUID } from 'node:crypto';
import type { MemberRole } from '@bookly/db';
import { openTestDatabase } from '@bookly/db/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  changeRole,
  createBusiness,
  leaveBusiness,
  listMembers,
  removeMember,
} from '../src/index.js';

const { db, createUser, cleanUp } = openTestDatabase();
const users: string[] = [];
let tenantId: string;

interface Person {
  userId: string;
  memberId: string;
}
let owner: Person;

async function newUser() {
  const id = await createUser();
  users.push(id);
  return id;
}

async function newBusiness() {
  const userId = await newUser();
  const input = { name: 'Team test', timezone: 'UTC', currency: 'EUR' };
  const { id } = await createBusiness(db, { id: userId, email: 'owner@bookly.test' }, input);
  const [member] = await listMembers(db, { tenantId: id, userId });
  return { id, owner: { userId, memberId: member?.id ?? '' } };
}

async function join(role: MemberRole): Promise<Person> {
  const userId = await newUser();
  const data = { tenantId, userId, email: `${role}@bookly.test`, role };
  const { id } = await db.withTenant(tenantId, (tx) => tx.membership.create({ data }));
  return { userId, memberId: id };
}

beforeEach(async () => {
  const business = await newBusiness();
  tenantId = business.id;
  owner = business.owner;
});
afterAll(() => cleanUp(users));

const as = ({ userId }: Person) => ({ tenantId, userId });
const roles = async () => (await listMembers(db, as(owner))).map(({ role }) => role).sort();
const owners = async () => (await roles()).filter((role) => role === 'owner').length;
const notAllowed = { code: 'ROLE_NOT_ALLOWED' };
const lastOwner = { code: 'LAST_OWNER' };

it('lists the team and marks the person who asks', async () => {
  const staff = await join('staff');
  const list = await listMembers(db, as(staff));
  expect(list.map(({ email, role, isYou }) => ({ email, role, isYou }))).toEqual([
    { email: 'owner@bookly.test', role: 'owner', isYou: false },
    { email: 'staff@bookly.test', role: 'staff', isYou: true },
  ]);
});

describe('admins', () => {
  it('change and remove admins and staff', async () => {
    const [admin, staff] = [await join('admin'), await join('staff')];
    await changeRole(db, as(admin), staff.memberId, 'admin');
    expect(await roles()).toEqual(['admin', 'admin', 'owner']);
    await removeMember(db, as(admin), staff.memberId);
    expect(await roles()).toEqual(['admin', 'owner']);
  });

  it('cannot step down themselves, but others can do it for them, and they can leave', async () => {
    const [admin, colleague] = [await join('admin'), await join('admin')];
    await expect(changeRole(db, as(admin), admin.memberId, 'staff')).rejects.toMatchObject(
      notAllowed,
    );
    await changeRole(db, as(owner), admin.memberId, 'staff');
    await leaveBusiness(db, as(colleague));
    expect(await roles()).toEqual(['owner', 'staff']);
  });

  it('cannot make anyone an owner, themselves included', async () => {
    const [admin, staff] = [await join('admin'), await join('staff')];
    for (const { memberId } of [admin, staff]) {
      await expect(changeRole(db, as(admin), memberId, 'owner')).rejects.toMatchObject(notAllowed);
    }
  });

  it('cannot change or remove an owner, even when there are two', async () => {
    const [admin] = [await join('admin'), await join('owner')];
    await expect(changeRole(db, as(admin), owner.memberId, 'staff')).rejects.toMatchObject(
      notAllowed,
    );
    await expect(removeMember(db, as(admin), owner.memberId)).rejects.toMatchObject(notAllowed);
    expect(await owners()).toBe(2);
  });
});

it('staff can only leave', async () => {
  const [staff, other] = [await join('staff'), await join('staff')];
  await expect(changeRole(db, as(staff), staff.memberId, 'admin')).rejects.toMatchObject(
    notAllowed,
  );
  await expect(removeMember(db, as(staff), other.memberId)).rejects.toMatchObject(notAllowed);
  await leaveBusiness(db, as(staff));
  expect(await roles()).toEqual(['owner', 'staff']);
});

describe('the last owner', () => {
  it('cannot leave, step down or be removed', async () => {
    await join('admin');
    await expect(leaveBusiness(db, as(owner))).rejects.toMatchObject(lastOwner);
    await expect(changeRole(db, as(owner), owner.memberId, 'admin')).rejects.toMatchObject(
      lastOwner,
    );
    await expect(removeMember(db, as(owner), owner.memberId)).rejects.toMatchObject(lastOwner);
    expect(await owners()).toBe(1);
  });

  it('can leave after making someone else an owner', async () => {
    const admin = await join('admin');
    await changeRole(db, as(owner), admin.memberId, 'owner');
    await leaveBusiness(db, as(owner));
    const list = await listMembers(db, as(admin));
    expect(list.map(({ id, role }) => ({ id, role }))).toEqual([
      { id: admin.memberId, role: 'owner' },
    ]);
  });

  // One request alone is always fine here. Only the lock keeps the second one
  // from acting on what it read before the first one finished.
  it.each([
    [
      'demote each other',
      (me: Person, other: Person) => changeRole(db, as(me), other.memberId, 'staff'),
    ],
    ['remove each other', (me: Person, other: Person) => removeMember(db, as(me), other.memberId)],
    ['step down', (me: Person) => changeRole(db, as(me), me.memberId, 'staff')],
    ['leave', (me: Person) => leaveBusiness(db, as(me))],
  ])('is still there when two owners %s at the same moment', async (_name, act) => {
    for (let round = 0; round < 15; round++) {
      const business = await newBusiness();
      tenantId = business.id;
      owner = business.owner;
      const second = await join('owner');
      const results = await Promise.allSettled([act(owner, second), act(second, owner)]);
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      expect(await owners()).toBe(1);
    }
  });
});

it('does nothing when the role stays the same, even for the last owner', async () => {
  const member = await changeRole(db, as(owner), owner.memberId, 'owner');
  expect(member).toMatchObject({ role: 'owner', isYou: true });
  const log = await db.withTenant(tenantId, (tx) => tx.auditLogEntry.findMany());
  expect(log.map(({ action }) => action)).toEqual(['business.created']);
});

it('does not reach members of another business', async () => {
  const other = await newBusiness();
  for (const memberId of [other.owner.memberId, randomUUID()]) {
    const missing = { code: 'MEMBER_NOT_FOUND' };
    await expect(changeRole(db, as(owner), memberId, 'staff')).rejects.toMatchObject(missing);
    await expect(removeMember(db, as(owner), memberId)).rejects.toMatchObject(missing);
  }
  await expect(leaveBusiness(db, as(other.owner))).rejects.toMatchObject({
    code: 'BUSINESS_NOT_FOUND',
  });
});

it('records changes with user IDs and without email addresses', async () => {
  const staff = await join('staff');
  await changeRole(db, as(owner), staff.memberId, 'admin');
  await removeMember(db, as(owner), staff.memberId);
  const leaver = await join('staff');
  await leaveBusiness(db, as(leaver));

  const log = await db.withTenant(tenantId, (tx) =>
    tx.auditLogEntry.findMany({ orderBy: { createdAt: 'asc' } }),
  );
  expect(
    log.slice(1).map(({ actor, action, target, data }) => [actor, action, target, data]),
  ).toEqual([
    [
      `user:${owner.userId}`,
      'member.role_changed',
      `user:${staff.userId}`,
      { from: 'staff', to: 'admin' },
    ],
    [`user:${owner.userId}`, 'member.removed', `user:${staff.userId}`, { role: 'admin' }],
    [`user:${leaver.userId}`, 'member.left', `user:${leaver.userId}`, { role: 'staff' }],
  ]);
  expect(JSON.stringify(log)).not.toContain('@');
});
