import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TenantTx } from '../src/index.js';
import { app, auth, db, disconnect, migrator } from './clients.js';

const a = { tenantId: randomUUID(), userId: randomUUID() };
const b = { tenantId: randomUUID(), userId: randomUUID() };
const email = 'someone@bookly.test';
const tokenHash = () => randomBytes(32).toString('hex');
const tomorrow = () => new Date(Date.now() + 86_400_000);

const tenant = (id: string) => ({
  id,
  name: 'Test',
  slug: `test-${id}`,
  timezone: 'Europe/Copenhagen',
  currency: 'EUR',
});

const invitation = (tenantId: string) => ({
  tenantId,
  email,
  role: 'staff' as const,
  tokenHash: tokenHash(),
  expiresAt: tomorrow(),
});

const entry = (tenantId: string) => ({ tenantId, actor: 'test', action: 'test', target: 'test' });

const category = (tenantId: string) => ({ tenantId, name: 'Hair', position: 1 });

const service = (tenantId: string) => ({
  tenantId,
  name: 'Haircut',
  durationMin: 45,
  priceMinor: 8500,
  position: 1,
});

beforeAll(async () => {
  for (const { tenantId, userId } of [a, b]) {
    await auth.$executeRaw`insert into auth.users (id) values (${userId}::uuid)`;
    await db.withTenant(tenantId, async (tx) => {
      await tx.tenant.create({ data: tenant(tenantId) });
      await tx.membership.create({ data: { tenantId, userId, email, role: 'owner' } });
      await tx.invitation.create({ data: invitation(tenantId) });
      await tx.auditLogEntry.create({ data: entry(tenantId) });
      await tx.serviceCategory.create({ data: category(tenantId) });
      await tx.service.create({ data: service(tenantId) });
    });
  }
});

afterAll(async () => {
  await migrator.tenant.deleteMany({ where: { id: { in: [a.tenantId, b.tenantId] } } });
  await auth.$executeRaw`delete from auth.users where id in (${a.userId}::uuid, ${b.userId}::uuid)`;
  await disconnect();
});

interface TableCase {
  tenantIds: (tx: TenantTx) => Promise<string[]>;
  insert: (tx: TenantTx, tenantId: string) => Promise<unknown>;
  /** Missing where bookly_app may not change rows at all. */
  update?: (tx: TenantTx, tenantId: string) => Promise<{ count: number }>;
}

/** Every table, with the ways to read, add to and change it. */
const tables: Record<string, TableCase> = {
  tenants: {
    tenantIds: async (tx: TenantTx) => (await tx.tenant.findMany()).map((row) => row.id),
    insert: (tx: TenantTx, tenantId: string) =>
      // A new ID, so that RLS refuses it and not the primary key.
      tx.tenant.create({ data: { ...tenant(randomUUID()), name: tenantId } }),
    update: (tx: TenantTx, id: string) =>
      tx.tenant.updateMany({ where: { id }, data: { name: 'x' } }),
  },
  memberships: {
    tenantIds: async (tx: TenantTx) => (await tx.membership.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      // User A is not in business B yet, so no unique key is in the way.
      tx.membership.create({
        data: {
          tenantId,
          userId: tenantId === b.tenantId ? a.userId : b.userId,
          email,
          role: 'owner',
        },
      }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.membership.updateMany({ where: { tenantId }, data: { role: 'staff' } }),
  },
  invitations: {
    tenantIds: async (tx: TenantTx) => (await tx.invitation.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.invitation.create({ data: invitation(tenantId) }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.invitation.updateMany({ where: { tenantId }, data: { acceptedAt: new Date() } }),
  },
  service_categories: {
    tenantIds: async (tx: TenantTx) =>
      (await tx.serviceCategory.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.serviceCategory.create({ data: category(tenantId) }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.serviceCategory.updateMany({ where: { tenantId }, data: { name: 'x' } }),
  },
  services: {
    tenantIds: async (tx: TenantTx) => (await tx.service.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) => tx.service.create({ data: service(tenantId) }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.service.updateMany({ where: { tenantId }, data: { priceMinor: 0 } }),
  },
  audit_log: {
    tenantIds: async (tx: TenantTx) =>
      (await tx.auditLogEntry.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) => tx.auditLogEntry.create({ data: entry(tenantId) }),
  },
};

describe.each(Object.entries(tables))('%s', (_name, table) => {
  it('shows a tenant only its own rows', async () => {
    expect(await db.withTenant(a.tenantId, table.tenantIds)).toEqual([a.tenantId]);
  });

  it('shows nothing when no tenant is set', async () => {
    expect(await table.tenantIds(app)).toEqual([]);
    // What a connection looks like after a transaction that did set one.
    const empty = app.$transaction(async (tx) => {
      await tx.$executeRaw`select set_config('app.tenant_id', '', true)`;
      return table.tenantIds(tx);
    });
    expect(await empty).toEqual([]);
  });

  it('refuses rows for another tenant', async () => {
    await expect(db.withTenant(a.tenantId, (tx) => table.insert(tx, b.tenantId))).rejects.toThrow(
      /row-level security/,
    );
  });

  it('refuses rows when no tenant is set', async () => {
    await expect(table.insert(app, b.tenantId)).rejects.toThrow(/row-level security/);
  });

  it.runIf(table.update)("does not change another tenant's rows", async () => {
    const result = await db.withTenant(a.tenantId, (tx) => table.update!(tx, b.tenantId));
    expect(result.count).toBe(0);
  });
});

it("cannot delete another tenant's rows", async () => {
  const deleted = await db.withTenant(a.tenantId, async (tx) => [
    await tx.membership.deleteMany({ where: { tenantId: b.tenantId } }),
    await tx.invitation.deleteMany({ where: { tenantId: b.tenantId } }),
    await tx.serviceCategory.deleteMany({ where: { tenantId: b.tenantId } }),
  ]);
  expect(deleted).toEqual([{ count: 0 }, { count: 0 }, { count: 0 }]);
});

it('cannot move a row to another tenant', async () => {
  const move = db.withTenant(a.tenantId, (tx) =>
    tx.invitation.updateMany({ data: { tenantId: b.tenantId } }),
  );
  await expect(move).rejects.toThrow(/row-level security/);
});

describe('rules on the data', () => {
  it.each([
    ['an owner invitation', { role: 'owner' as const }, /invitations_role_not_owner/],
    ['an upper-case email', { email: 'Some@bookly.test' }, /invitations_email_lower_case/],
    ['a raw token', { tokenHash: 'raw-token' }, /invitations_token_hash_format/],
  ])('refuses %s', async (_name, change, error) => {
    const data = { ...invitation(a.tenantId), ...change };
    await expect(db.withTenant(a.tenantId, (tx) => tx.invitation.create({ data }))).rejects.toThrow(
      error,
    );
  });

  it.each(['Upper', 'with space', '-start', 'a--b', ''])('refuses the slug "%s"', async (slug) => {
    const change = db.withTenant(a.tenantId, (tx) => tx.tenant.updateMany({ data: { slug } }));
    await expect(change).rejects.toThrow(/tenants_slug_format/);
  });

  it.each([
    ['a colour that is more than a colour', { accentColor: '#005136;}' }, /accent_color_format/],
    ['an endless address', { address: 'x'.repeat(201) }, /address_length/],
    ['an empty phone number instead of none', { phone: '' }, /phone_length/],
    ['an endless email', { contactEmail: 'x'.repeat(255) }, /contact_email_length/],
    ["another business's logo", { logoKey: `${b.tenantId}/logo-x.png` }, /logo_key_own/],
    ["another business's cover", { coverKey: `${b.tenantId}/cover-x.png` }, /cover_key_own/],
    ['a cover as the logo', { logoKey: `${a.tenantId}/cover-x.png` }, /logo_key_own/],
  ])('refuses %s', async (_name, data, error) => {
    const change = db.withTenant(a.tenantId, (tx) => tx.tenant.updateMany({ data }));
    await expect(change).rejects.toThrow(error);
  });

  it('accepts a complete profile', async () => {
    const data = {
      ...{ accentColor: '#005136', address: 'Bredgade 42', phone: '+45 12345678' },
      ...{ contactEmail: email, logoKey: `${a.tenantId}/logo-x.png` },
      coverKey: `${a.tenantId}/cover-x.jpg`,
    };
    const { count } = await db.withTenant(a.tenantId, (tx) => tx.tenant.updateMany({ data }));
    expect(count).toBe(1);
  });

  it.each([
    ['a service without a name', { name: '' }, /services_name_length/],
    ['an endless description', { description: 'x'.repeat(501) }, /description_length/],
    ['an empty description instead of none', { description: '' }, /description_length/],
    ['a service that takes no time', { durationMin: 0 }, /duration_range/],
    ['a service longer than a day', { durationMin: 1441 }, /duration_range/],
    ['a negative buffer before', { bufferBeforeMin: -1 }, /buffer_before_range/],
    ['an endless buffer after', { bufferAfterMin: 241 }, /buffer_after_range/],
    ['a negative price', { priceMinor: -1 }, /price_range/],
    ['an endless price', { priceMinor: 1_000_000_001 }, /price_range/],
  ])('refuses %s', async (_name, change, error) => {
    const data = { ...service(a.tenantId), ...change };
    await expect(db.withTenant(a.tenantId, (tx) => tx.service.create({ data }))).rejects.toThrow(
      error,
    );
  });

  it('refuses a category without a name', async () => {
    const data = { ...category(a.tenantId), name: '' };
    await expect(
      db.withTenant(a.tenantId, (tx) => tx.serviceCategory.create({ data })),
    ).rejects.toThrow(/service_categories_name_length/);
  });

  it("refuses a service in another business's category", async () => {
    const other = await db.withTenant(b.tenantId, (tx) => tx.serviceCategory.findFirstOrThrow());
    const data = { ...service(a.tenantId), categoryId: other.id };
    await expect(db.withTenant(a.tenantId, (tx) => tx.service.create({ data }))).rejects.toThrow(
      /[Ff]oreign key/,
    );
  });

  it('never deletes services', async () => {
    const remove = db.withTenant(a.tenantId, (tx) => tx.service.deleteMany());
    await expect(remove).rejects.toThrow(/permission denied/);
  });

  it('refuses a member who is not a real user', async () => {
    const data = { tenantId: a.tenantId, userId: randomUUID(), email, role: 'staff' as const };
    await expect(db.withTenant(a.tenantId, (tx) => tx.membership.create({ data }))).rejects.toThrow(
      /[Ff]oreign key/,
    );
  });

  it('removes memberships when the user is deleted', async () => {
    const userId = randomUUID();
    await auth.$executeRaw`insert into auth.users (id) values (${userId}::uuid)`;
    const data = { tenantId: a.tenantId, userId, email, role: 'staff' as const };
    await db.withTenant(a.tenantId, (tx) => tx.membership.create({ data }));

    await auth.$executeRaw`delete from auth.users where id = ${userId}::uuid`;

    expect(
      await db.withTenant(a.tenantId, (tx) => tx.membership.findMany({ where: { userId } })),
    ).toEqual([]);
  });

  it('never changes or deletes audit entries', async () => {
    const update = db.withTenant(a.tenantId, (tx) =>
      tx.auditLogEntry.updateMany({ data: { action: 'x' } }),
    );
    await expect(update).rejects.toThrow(/permission denied/);
    const remove = db.withTenant(a.tenantId, (tx) => tx.auditLogEntry.deleteMany());
    await expect(remove).rejects.toThrow(/permission denied/);
  });
});
