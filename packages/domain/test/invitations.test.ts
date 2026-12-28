import { openTestDatabase } from '@bookly/db/testing';
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  acceptInvitation,
  cancelInvitation,
  createBusiness,
  invitationToken,
  inviteMember,
  leaveBusiness,
  listInvitations,
} from '../src/index.js';

const { db, createUser, cleanUp } = openTestDatabase();
const users: string[] = [];
const newUser = async () => {
  const id = await createUser();
  users.push(id);
  return id;
};

const now = new Date('2026-12-23T12:00:00Z');
const later = (days: number, ms = 0) => new Date(now.getTime() + days * 86_400_000 + ms);
const email = 'maren@bookly.test';
const linkSecret = 'a secret that only the tests know';

let ownerId: string;
let guestId: string;
let tenantId: string;

beforeAll(async () => {
  ownerId = await newUser();
});
beforeEach(async () => {
  guestId = await newUser();
  const input = { name: 'Invitation test', timezone: 'UTC', currency: 'EUR' };
  tenantId = (await createBusiness(db, { id: ownerId, email: 'owner@bookly.test' }, input)).id;
});
afterAll(() => cleanUp(users));

const invite = (role: 'admin' | 'staff' = 'staff', userId = ownerId, to = email) =>
  inviteMember(db, { tenantId, userId, now, linkSecret }, { email: to, role });

const accept = (token: string, options: { id?: string; email?: string; at?: Date } = {}) =>
  acceptInvitation(db, {
    user: { id: options.id ?? guestId, email: options.email ?? email },
    token,
    now: options.at ?? now,
  });

const members = () => db.withTenant(tenantId, (tx) => tx.membership.count());

describe('inviteMember', () => {
  it('stores only a hash of the token', async () => {
    const { token } = await invite();
    const stored = await db.withTenant(tenantId, async (tx) => [
      await tx.invitation.findMany(),
      await tx.auditLogEntry.findMany(),
    ]);
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it('makes another link each time, which needs the secret', async () => {
    const [first, second] = [await invite(), await invite()];
    expect(first.token).not.toBe(second.token);
    expect(invitationToken(linkSecret, second.id)).toBe(second.token);
    expect(invitationToken('another secret', second.id)).not.toBe(second.token);
  });

  it('leaves links alone that were sent when they were still random', async () => {
    const { id } = await invite();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await db.withTenant(tenantId, (tx) =>
      tx.invitation.update({ where: { id }, data: { tokenHash } }),
    );
    expect(await accept(token)).toEqual({ tenantId, role: 'staff' });
  });

  it('keeps the email address out of the audit log', async () => {
    await accept((await invite()).token);
    const log = await db.withTenant(tenantId, (tx) => tx.auditLogEntry.findMany());
    expect(log.map(({ action }) => action).sort()).toEqual([
      'business.created',
      'member.invited',
      'member.joined',
    ]);
    expect(JSON.stringify(log)).not.toContain(email);
  });

  it('lets an admin invite, but not staff', async () => {
    await accept((await invite('admin')).token);
    const staffEmail = 'soren@bookly.test';
    const invitation = await invite('staff', guestId, staffEmail);

    const staffId = await newUser();
    await accept(invitation.token, { id: staffId, email: staffEmail });
    await expect(invite('staff', staffId)).rejects.toMatchObject({ code: 'ROLE_NOT_ALLOWED' });
  });

  it('does not let outsiders invite', async () => {
    await expect(invite('staff', guestId)).rejects.toMatchObject({ code: 'BUSINESS_NOT_FOUND' });
  });

  it('refuses someone who is on the team, until they left', async () => {
    await accept((await invite()).token);
    await expect(invite('admin')).rejects.toMatchObject({ code: 'ALREADY_MEMBER' });
    await expect(invite('staff', ownerId, 'owner@bookly.test')).rejects.toMatchObject({
      code: 'ALREADY_MEMBER',
    });

    await leaveBusiness(db, { tenantId, userId: guestId });
    await expect(invite()).resolves.toBeDefined();
  });

  it('replaces an earlier invitation to the same address', async () => {
    const first = await invite();
    const second = await invite();
    await expect(accept(first.token)).rejects.toMatchObject({ code: 'INVITATION_NOT_FOUND' });
    await expect(accept(second.token)).resolves.toBeDefined();
  });
});

describe('acceptInvitation', () => {
  it('adds the user with the invited role', async () => {
    const { token } = await invite('admin');
    expect(await accept(token)).toEqual({ tenantId, role: 'admin' });
    expect(await members()).toBe(2);
  });

  it('ignores upper and lower case in the email', async () => {
    await expect(accept((await invite()).token, { email: 'Maren@Bookly.test' })).resolves.toEqual({
      tenantId,
      role: 'staff',
    });
  });

  it('refuses another email address, and keeps the invitation usable', async () => {
    const { token } = await invite();
    await expect(accept(token, { email: 'other@bookly.test' })).rejects.toMatchObject({
      code: 'INVITATION_WRONG_EMAIL',
    });
    await expect(accept(token)).resolves.toBeDefined();
  });

  it('works until just before it expires', async () => {
    const { token } = await invite();
    await expect(accept(token, { at: later(7) })).rejects.toMatchObject({
      code: 'INVITATION_EXPIRED',
    });
    await expect(accept(token, { at: later(7, -1) })).resolves.toBeDefined();
  });

  it('refuses an unknown token', async () => {
    await expect(accept('unknown')).rejects.toMatchObject({ code: 'INVITATION_NOT_FOUND' });
  });

  it('treats a second click by the same person as success', async () => {
    const { token } = await invite();
    await accept(token);
    expect(await accept(token)).toEqual({ tenantId, role: 'staff' });
    expect(await members()).toBe(2);
  });

  it('cannot be used again after the person was removed', async () => {
    const { token } = await invite();
    await accept(token);
    await db.withTenant(tenantId, (tx) => tx.membership.deleteMany({ where: { userId: guestId } }));
    await expect(accept(token)).rejects.toMatchObject({ code: 'INVITATION_USED' });
  });

  it('says so when the user is already a member', async () => {
    // They joined with an earlier address, so inviting the new one is possible.
    const earlier = 'maren.old@bookly.test';
    await accept((await invite('staff', ownerId, earlier)).token, { email: earlier });
    await expect(accept((await invite('admin')).token)).rejects.toMatchObject({
      code: 'ALREADY_MEMBER',
    });
  });

  it('lets one of ten people win who use the link at the same moment', async () => {
    const { token } = await invite();
    const ids = await Promise.all(Array.from({ length: 10 }, newUser));
    const results = await Promise.allSettled(ids.map((id) => accept(token, { id })));
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await members()).toBe(2);
  });
});

describe('open invitations', () => {
  const cancel = (id: string) => cancelInvitation(db, { tenantId, userId: ownerId }, id);

  it('lists them without the token or its hash, and marks expired ones', async () => {
    const { id, token, expiresAt } = await invite('admin');
    const expected = { id, email, role: 'admin', expiresAt: expiresAt.toISOString() };
    const list = (at: Date) => listInvitations(db, { tenantId, now: at });

    expect(await list(now)).toEqual([{ ...expected, isExpired: false }]);
    expect(await list(later(7))).toEqual([{ ...expected, isExpired: true }]);

    await accept(token);
    expect(await list(now)).toEqual([]);
  });

  it('stops the link when cancelled', async () => {
    const { id, token } = await invite();
    await cancel(id);
    await expect(accept(token)).rejects.toMatchObject({ code: 'INVITATION_NOT_FOUND' });
    await expect(cancel(id)).rejects.toMatchObject({ code: 'INVITATION_NOT_FOUND' });
  });

  it('cannot cancel an accepted one', async () => {
    const { id, token } = await invite();
    await accept(token);
    await expect(cancel(id)).rejects.toMatchObject({ code: 'INVITATION_NOT_FOUND' });
    expect(await members()).toBe(2);
  });
});
