import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addTestAppointment } from '../src/testing.js';
import { auth, db, disconnect, migrator } from './clients.js';

const userId = randomUUID();
const owned = randomUUID();
const joined = randomUUID();
const slug = (id: string) => `test-${id}`;
const tokenHash = randomBytes(32).toString('hex');
let invitationId: string;

beforeAll(async () => {
  await auth.$executeRaw`insert into auth.users (id) values (${userId}::uuid)`;
  for (const [id, role] of [
    [owned, 'owner'],
    [joined, 'staff'],
  ] as const) {
    await db.withTenant(id, async (tx) => {
      const data = { id, name: 'Test', slug: slug(id), timezone: 'UTC', currency: 'EUR' };
      await tx.tenant.create({ data });
      await tx.membership.create({
        data: { tenantId: id, userId, email: 'someone@bookly.test', role },
      });
    });
  }
  const invitation = await db.withTenant(owned, (tx) =>
    tx.invitation.create({
      data: {
        tenantId: owned,
        email: 'someone@bookly.test',
        role: 'staff',
        tokenHash,
        // Expired: the lookup still finds it, and the caller decides.
        expiresAt: new Date(0),
      },
    }),
  );
  invitationId = invitation.id;
});

afterAll(async () => {
  await migrator.tenant.deleteMany({ where: { id: { in: [owned, joined] } } });
  await auth.$executeRaw`delete from auth.users where id = ${userId}::uuid`;
  await disconnect();
});

// toEqual on the whole result also proves that nothing else is returned.
describe('lookups before the tenant is known', () => {
  it('finds a tenant by slug', async () => {
    expect(await db.findTenantIdBySlug(slug(owned))).toBe(owned);
    expect(await db.findTenantIdBySlug('no-such-business')).toBeNull();
  });

  it('finds every business of a user, with the role', async () => {
    expect(await db.findMembershipsByUser(userId)).toEqual([
      { tenantId: owned, role: 'owner' },
      { tenantId: joined, role: 'staff' },
    ]);
    expect(await db.findMembershipsByUser(randomUUID())).toEqual([]);
  });

  it('finds an invitation by token hash', async () => {
    expect(await db.findInvitationByTokenHash(tokenHash)).toEqual({
      invitationId,
      tenantId: owned,
    });
    expect(await db.findInvitationByTokenHash('0'.repeat(64))).toBeNull();
  });

  it('finds an appointment by the hash of its link, in every state', async () => {
    const { id: staffId } = await db.withTenant(joined, (tx) =>
      tx.staff.create({ data: { tenantId: joined, name: 'Soren', position: 2 } }),
    );
    const times = { startsAt: new Date(0), endsAt: new Date(60_000) };
    const cancelled = { tenantId: joined, staffId, status: 'cancelled', ...times } as const;
    const { id } = await addTestAppointment(db, cancelled);
    // Without a link. Nothing may find it, also not an empty hash.
    await addTestAppointment(db, cancelled);
    const manageTokenHash = randomBytes(32).toString('hex');
    await db.withTenant(joined, (tx) =>
      tx.appointment.update({ where: { id }, data: { manageTokenHash } }),
    );
    const find = (hash: string) => db.findAppointmentByManageTokenHash(hash);
    expect(await find(manageTokenHash)).toEqual({ appointmentId: id, tenantId: joined });
    for (const wrong of ['', '%', manageTokenHash.slice(0, -1), manageTokenHash.toUpperCase()]) {
      expect(await find(wrong)).toBeNull();
    }
  });

  it('finds due appointments of every business, exactly from the moment on', async () => {
    // Before all others, so that only these are due.
    const time = (minute: number) => new Date(Date.UTC(1990, 0, 1, 9, minute));
    const add = async (tenantId: string, status: 'held' | 'confirmed' | 'cancelled') => {
      const { id: staffId } = await db.withTenant(tenantId, (tx) =>
        tx.staff.create({ data: { tenantId, name: 'Maren', position: 1 } }),
      );
      const times = { startsAt: time(0), endsAt: time(30) };
      const { id } = await addTestAppointment(db, { tenantId, staffId, status, ...times });
      return { appointmentId: id, tenantId };
    };
    const due = [await add(owned, 'held'), await add(joined, 'confirmed')];
    await add(owned, 'cancelled');
    expect(await db.findDueAppointments(new Date(time(30).getTime() - 1), 10)).toEqual([]);
    const found = await db.findDueAppointments(time(30), 10);
    expect(found).toHaveLength(2);
    expect(found).toEqual(expect.arrayContaining(due));
    expect(await db.findDueAppointments(time(30), 1)).toHaveLength(1);
  });

  it.each(['anon', 'authenticated'])('%s cannot call them', async (role) => {
    const rows = await auth.$queryRaw`
      select p.proname::text as name from pg_proc p
      where p.pronamespace = 'app'::regnamespace and p.prosecdef
        and has_function_privilege(${role}, p.oid, 'execute')`;
    expect(rows).toEqual([]);
  });
});
