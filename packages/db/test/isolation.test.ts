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

const person = (tenantId: string) => ({ tenantId, name: 'Maren', position: 1 });

const day = new Date('2026-12-28');
const shift = (tenantId: string, staffId: string = randomUUID()) => ({
  ...{ tenantId, staffId, startMin: 540, endMin: 1020 },
});
const holiday = (tenantId: string) => ({
  ...{ tenantId, startsOn: day, endsOn: day, status: 'approved' as const },
});

const customer = (tenantId: string) => ({ tenantId, name: 'Freja', email });
// Far away: a worker on the same database completes appointments that are over.
const nine = new Date('2098-12-28T09:00:00Z');
const ten = new Date('2098-12-28T10:00:00Z');
const appointment = (
  tenantId: string,
  ids: { staffId: string; serviceId: string; customerId: string } = {
    ...{ staffId: randomUUID(), serviceId: randomUUID(), customerId: randomUUID() },
  },
) => ({
  ...{ tenantId, ...ids, source: 'page' as const },
  ...{ status: 'confirmed' as const, startsAt: nine, endsAt: ten },
  ...{ blockedFrom: nine, blockedTo: ten, priceMinor: 8500, currency: 'EUR' },
  ...{ policySnapshot: {}, idempotencyKey: randomUUID() },
});
const event = (tenantId: string, appointmentId: string = randomUUID()) => ({
  ...{ tenantId, appointmentId, type: 'created', actor: 'customer' },
});

const payment = (tenantId: string, appointmentId: string = randomUUID()) => ({
  ...{ tenantId, appointmentId, stripeAccountId: 'acct_x', amountMinor: 2000, currency: 'EUR' },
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
      const { id: serviceId } = await tx.service.create({ data: service(tenantId) });
      const { id: staffId } = await tx.staff.create({ data: person(tenantId) });
      await tx.staffService.create({ data: { tenantId, staffId, serviceId } });
      await tx.workingHours.create({ data: { ...shift(tenantId, staffId), weekday: 1 } });
      await tx.scheduleOverride.create({ data: { ...shift(tenantId, staffId), date: day } });
      await tx.timeOff.create({ data: holiday(tenantId) });
      const { id: customerId } = await tx.customer.create({ data: customer(tenantId) });
      const data = appointment(tenantId, { staffId, serviceId, customerId });
      const { id } = await tx.appointment.create({ data });
      await tx.appointmentEvent.create({ data: event(tenantId, id) });
      await tx.payment.create({ data: payment(tenantId, id) });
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
  staff: {
    tenantIds: async (tx: TenantTx) => (await tx.staff.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) => tx.staff.create({ data: person(tenantId) }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.staff.updateMany({ where: { tenantId }, data: { bookable: false } }),
  },
  staff_services: {
    tenantIds: async (tx: TenantTx) =>
      (await tx.staffService.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.staffService.create({
        data: { tenantId, staffId: randomUUID(), serviceId: randomUUID() },
      }),
  },
  working_hours: {
    tenantIds: async (tx: TenantTx) =>
      (await tx.workingHours.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.workingHours.create({ data: { ...shift(tenantId), weekday: 1 } }),
  },
  schedule_overrides: {
    tenantIds: async (tx: TenantTx) =>
      (await tx.scheduleOverride.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.scheduleOverride.create({ data: { ...shift(tenantId), date: day } }),
  },
  time_off: {
    tenantIds: async (tx: TenantTx) => (await tx.timeOff.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) => tx.timeOff.create({ data: holiday(tenantId) }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.timeOff.updateMany({ where: { tenantId }, data: { reason: 'x' } }),
  },
  customers: {
    tenantIds: async (tx: TenantTx) => (await tx.customer.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.customer.create({ data: { ...customer(tenantId), email: null } }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.customer.updateMany({ where: { tenantId }, data: { notes: 'x' } }),
  },
  appointments: {
    tenantIds: async (tx: TenantTx) => (await tx.appointment.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.appointment.create({ data: appointment(tenantId) }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.appointment.updateMany({ where: { tenantId }, data: { status: 'cancelled' } }),
  },
  appointment_events: {
    tenantIds: async (tx: TenantTx) =>
      (await tx.appointmentEvent.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) =>
      tx.appointmentEvent.create({ data: event(tenantId) }),
  },
  payments: {
    tenantIds: async (tx: TenantTx) => (await tx.payment.findMany()).map((row) => row.tenantId),
    insert: (tx: TenantTx, tenantId: string) => tx.payment.create({ data: payment(tenantId) }),
    update: (tx: TenantTx, tenantId: string) =>
      tx.payment.updateMany({
        where: { tenantId },
        data: { stripePaymentIntentId: 'pi_x', status: 'paid', paidAt: new Date() },
      }),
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
    await tx.staffService.deleteMany({ where: { tenantId: b.tenantId } }),
    await tx.workingHours.deleteMany({ where: { tenantId: b.tenantId } }),
    await tx.scheduleOverride.deleteMany({ where: { tenantId: b.tenantId } }),
    await tx.timeOff.deleteMany({ where: { tenantId: b.tenantId } }),
    await tx.staff.deleteMany({ where: { tenantId: b.tenantId } }),
  ]);
  expect(deleted).toEqual(deleted.map(() => ({ count: 0 })));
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
    ['a deposit without an amount', { paymentMode: 'deposit' as const }, /services_deposit/],
    ['an amount without a deposit', { depositMinor: 100 }, /services_deposit/],
    [
      'a deposit of nothing',
      { paymentMode: 'deposit' as const, depositMinor: 0 },
      /services_deposit/,
    ],
    [
      'all as a deposit',
      { paymentMode: 'deposit' as const, depositMinor: 8500 },
      /services_deposit/,
    ],
    [
      'a payment for nothing',
      { paymentMode: 'full' as const, priceMinor: 0 },
      /services_full_payment/,
    ],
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

  it.each([
    ['a person without a name', { name: '' }, /staff_name_length/],
    ['an endless name', { name: 'x'.repeat(101) }, /staff_name_length/],
    ['an empty title instead of none', { title: '' }, /staff_title_length/],
    ["another business's photo", { photoKey: `${b.tenantId}/staff-x.jpg` }, /photo_key_own/],
    ['the logo as a photo', { photoKey: `${a.tenantId}/logo-x.png` }, /photo_key_own/],
  ])('refuses %s', async (_name, change, error) => {
    const data = { ...person(a.tenantId), ...change };
    await expect(db.withTenant(a.tenantId, (tx) => tx.staff.create({ data }))).rejects.toThrow(
      error,
    );
  });

  it("refuses another business's login, service or person", async () => {
    const own = await db.withTenant(a.tenantId, (tx) => tx.staffService.findFirstOrThrow());
    const [other, login] = await db.withTenant(b.tenantId, async (tx) => [
      await tx.staffService.findFirstOrThrow(),
      await tx.membership.findFirstOrThrow(),
    ]);
    const { tenantId } = a;
    const attempts: ((tx: TenantTx) => Promise<unknown>)[] = [
      (tx: TenantTx) => tx.staff.create({ data: { ...person(tenantId), membershipId: login.id } }),
      (tx: TenantTx) =>
        tx.staffService.create({
          data: { tenantId, staffId: own.staffId, serviceId: other.serviceId },
        }),
      (tx: TenantTx) =>
        tx.staffService.create({
          data: { tenantId, staffId: other.staffId, serviceId: own.serviceId },
        }),
    ];
    for (const attempt of attempts) {
      await expect(db.withTenant(tenantId, attempt)).rejects.toThrow(/[Ff]oreign key/);
    }
  });

  describe('a login of a staff member', () => {
    async function withLogin() {
      const userId = randomUUID();
      await auth.$executeRaw`insert into auth.users (id) values (${userId}::uuid)`;
      const { tenantId } = a;
      const [membership, staff] = await db.withTenant(tenantId, async (tx) => {
        const created = await tx.membership.create({
          data: { tenantId, userId, email, role: 'staff' },
        });
        const data = { ...person(tenantId), membershipId: created.id };
        return [created, await tx.staff.create({ data })];
      });
      const find = () =>
        db.withTenant(tenantId, (tx) => tx.staff.findUniqueOrThrow({ where: { id: staff.id } }));
      return { userId, membership, find };
    }

    it('belongs to only one profile', async () => {
      const { userId, membership } = await withLogin();
      const data = { ...person(a.tenantId), membershipId: membership.id };
      await expect(db.withTenant(a.tenantId, (tx) => tx.staff.create({ data }))).rejects.toThrow(
        /[Uu]nique constraint/,
      );
      await auth.$executeRaw`delete from auth.users where id = ${userId}::uuid`;
    });

    it('is cleared when they leave the team, and the profile stays', async () => {
      const { userId, membership, find } = await withLogin();
      await db.withTenant(a.tenantId, (tx) =>
        tx.membership.delete({ where: { id: membership.id } }),
      );
      expect(await find()).toMatchObject({ tenantId: a.tenantId, membershipId: null });
      await auth.$executeRaw`delete from auth.users where id = ${userId}::uuid`;
    });

    it('is cleared when the account is deleted, and the profile stays', async () => {
      const { userId, find } = await withLogin();
      await auth.$executeRaw`delete from auth.users where id = ${userId}::uuid`;
      expect(await find()).toMatchObject({ tenantId: a.tenantId, membershipId: null });
    });
  });

  describe('booking policies', () => {
    const find = () => migrator.tenant.findUniqueOrThrow({ where: { id: a.tenantId } });

    it('have defaults', async () => {
      expect(await find()).toMatchObject({
        ...{ slotIntervalMin: 15, minNoticeMin: 120, maxDaysAhead: 60 },
        ...{ freeCancellationMin: 1440, customersCanReschedule: true },
      });
    });

    it.each([
      [{ slotIntervalMin: 0 }, /tenants_slot_interval/],
      [{ slotIntervalMin: 45 }, /tenants_slot_interval/],
      [{ minNoticeMin: -1 }, /tenants_min_notice/],
      [{ minNoticeMin: 10_081 }, /tenants_min_notice/],
      [{ maxDaysAhead: 6 }, /tenants_max_days_ahead/],
      [{ maxDaysAhead: 366 }, /tenants_max_days_ahead/],
      [{ freeCancellationMin: -1 }, /tenants_free_cancellation/],
      [{ freeCancellationMin: 10_081 }, /tenants_free_cancellation/],
    ])('refuse %j', async (data, error) => {
      const update = db.withTenant(a.tenantId, (tx) =>
        tx.tenant.update({ where: { id: a.tenantId }, data }),
      );
      await expect(update).rejects.toThrow(error);
    });
  });

  describe('schedules', () => {
    const staffOf = (tenantId: string) =>
      db.withTenant(tenantId, async (tx) => (await tx.staff.findFirstOrThrow()).id);

    it.each([
      ['weekday 0', { weekday: 0 }, /working_hours_weekday/],
      ['weekday 8', { weekday: 8 }, /working_hours_weekday/],
      ['an end before the start', { endMin: 539 }, /working_hours_times/],
      ['no length', { endMin: 540 }, /working_hours_times/],
      ['a start before midnight', { startMin: -1 }, /working_hours_times/],
      ['an end after midnight', { endMin: 1441 }, /working_hours_times/],
      ['the same start twice', { weekday: 1 }, /[Uu]nique constraint/],
    ])('refuse weekly hours with %s', async (_name, change, error) => {
      const data = { ...shift(a.tenantId, await staffOf(a.tenantId)), weekday: 2, ...change };
      const create = db.withTenant(a.tenantId, (tx) => tx.workingHours.create({ data }));
      await expect(create).rejects.toThrow(error);
    });

    it.each([
      ['a closed day with hours', { closed: true }],
      ['an open day without hours', { startMin: null, endMin: null }],
      ['only a start', { endMin: null }],
      ['an end before the start', { endMin: 1 }],
      ['an end after midnight', { endMin: 1441 }],
    ])('refuse an override with %s', async (_name, change) => {
      const data = { ...shift(a.tenantId, await staffOf(a.tenantId)), date: day, ...change };
      const create = db.withTenant(a.tenantId, (tx) => tx.scheduleOverride.create({ data }));
      await expect(create).rejects.toThrow(/schedule_overrides_times/);
    });

    it.each([
      ['a last day before the first', { endsOn: new Date('2026-12-27') }, /time_off_dates/],
      ['only a start', { startMin: 540 }, /time_off_times/],
      ['only an end', { endMin: 540 }, /time_off_times/],
      ['an end before the start', { startMin: 540, endMin: 530 }, /time_off_times/],
      [
        'hours over several days',
        { startMin: 540, endMin: 600, endsOn: new Date('2026-12-29') },
        /time_off_times/,
      ],
      ['an empty reason', { reason: '' }, /time_off_reason_length/],
      ['a long reason', { reason: 'x'.repeat(201) }, /time_off_reason_length/],
      ['a holiday that waits', { status: 'pending' as const }, /time_off_holiday_approved/],
    ])('refuse time off with %s', async (_name, change, error) => {
      const data = { ...holiday(a.tenantId), ...change };
      const create = db.withTenant(a.tenantId, (tx) => tx.timeOff.create({ data }));
      await expect(create).rejects.toThrow(error);
    });

    it('cannot belong to staff of another business', async () => {
      const foreign = await staffOf(b.tenantId);
      const row = shift(a.tenantId, foreign);
      const attempts = [
        (tx: TenantTx) => tx.workingHours.create({ data: { ...row, weekday: 3 } }),
        (tx: TenantTx) => tx.scheduleOverride.create({ data: { ...row, date: day } }),
        (tx: TenantTx) => tx.timeOff.create({ data: { ...holiday(a.tenantId), staffId: foreign } }),
      ];
      for (const attempt of attempts) {
        await expect(db.withTenant<unknown>(a.tenantId, attempt)).rejects.toThrow(/[Ff]oreign key/);
      }
    });
  });

  it('keeps demos away from the apps', async () => {
    const data = { name: 'x', tenantId: a.tenantId, userIds: [], expiresAt: tomorrow() };
    const attempts = [
      (tx: TenantTx) => tx.demo.findMany(),
      (tx: TenantTx) => tx.demo.create({ data }),
      (tx: TenantTx) => tx.demo.updateMany({ data }),
      (tx: TenantTx) => tx.demo.deleteMany(),
    ];
    for (const attempt of attempts) {
      await expect(db.withTenant<unknown>(a.tenantId, attempt)).rejects.toThrow(
        /permission denied/,
      );
    }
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

  it('never deletes customers and appointments, nor changes what happened to them', async () => {
    const attempts = [
      (tx: TenantTx) => tx.customer.deleteMany(),
      (tx: TenantTx) => tx.appointment.deleteMany(),
      (tx: TenantTx) => tx.appointmentEvent.deleteMany(),
      (tx: TenantTx) => tx.appointmentEvent.updateMany({ data: { type: 'x' } }),
    ];
    for (const attempt of attempts) {
      await expect(db.withTenant<unknown>(a.tenantId, attempt)).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it('never deletes payments, nor changes what has to be paid to whom', async () => {
    const attempts = [
      (tx: TenantTx) => tx.payment.deleteMany(),
      (tx: TenantTx) => tx.payment.updateMany({ data: { amountMinor: 1 } }),
      (tx: TenantTx) => tx.payment.updateMany({ data: { currency: 'JPY' } }),
      (tx: TenantTx) => tx.payment.updateMany({ data: { stripeAccountId: 'acct_y' } }),
    ];
    for (const attempt of attempts) {
      await expect(db.withTenant<unknown>(a.tenantId, attempt)).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it.each([
    ['a payment of nothing', { amountMinor: 0 }, /payments_amount_range/],
    ['a client secret', { stripePaymentIntentId: 'pi_1_secret_2' }, /payments_intent_format/],
    ['another kind of account', { stripeAccountId: 'cus_1' }, /payments_account_format/],
    ['paid without a time', { status: 'paid', stripePaymentIntentId: 'pi_1' }, /payments_paid/],
    ['paid without Stripe', { status: 'paid', paidAt: new Date() }, /payments_paid/],
  ] as const)('refuses %s', async (_name, change, error) => {
    const data = { ...payment(a.tenantId), ...change };
    await expect(db.withTenant(a.tenantId, (tx) => tx.payment.create({ data }))).rejects.toThrow(
      error,
    );
  });

  it("refuses a payment for another business's appointment, and a second one", async () => {
    const [own, other] = await Promise.all(
      [a, b].map(({ tenantId }) => db.withTenant(tenantId, (tx) => tx.payment.findFirstOrThrow())),
    );
    const add = (appointmentId = '') =>
      db.withTenant(a.tenantId, (tx) =>
        tx.payment.create({ data: payment(a.tenantId, appointmentId) }),
      );
    await expect(add(other?.appointmentId)).rejects.toThrow(/[Ff]oreign key/);
    await expect(add(own?.appointmentId)).rejects.toThrow(/[Uu]nique/);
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
