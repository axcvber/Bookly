import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TenantTx } from '../src/index.js';
import { db, disconnect, migrator } from './clients.js';

const tenantId: string = randomUUID();
const otherId: string = randomUUID();
/** Of the first business. */
let own: { staffId: string; serviceId: string; customerId: string };
/** Of the other one. */
let foreign: typeof own;

const inTenant = <T>(fn: (tx: TenantTx) => Promise<T>) => db.withTenant(tenantId, fn);

async function createTenant(id: string) {
  return db.withTenant(id, async (tx) => {
    await tx.tenant.create({
      data: { id, name: 'Test', slug: `test-${id}`, timezone: 'UTC', currency: 'EUR' },
    });
    const service = { tenantId: id, name: 'Haircut', durationMin: 60, priceMinor: 1, position: 1 };
    return {
      staffId: await addStaff(tx, id),
      serviceId: (await tx.service.create({ data: service })).id,
      customerId: (await tx.customer.create({ data: { tenantId: id, name: 'Freja' } })).id,
    };
  });
}

const addStaff = async (tx: TenantTx, id = tenantId, active = true) =>
  (await tx.staff.create({ data: { tenantId: id, name: 'Maren', position: 1, active } })).id;

beforeAll(async () => {
  own = await createTenant(tenantId);
  foreign = await createTenant(otherId);
});
afterAll(async () => {
  await migrator.tenant.deleteMany({ where: { id: { in: [tenantId, otherId] } } });
  await disconnect();
});

const at = (time: string) => new Date(`2027-01-04T${time}:00Z`);
type Data = Parameters<TenantTx['appointment']['create']>[0]['data'];

/** Without buffers, unless they are given. */
const appointment = (from: string, to: string, changes: object = {}) =>
  ({
    ...{ tenantId, ...own, status: 'confirmed', source: 'page' },
    ...{ startsAt: at(from), endsAt: at(to), blockedFrom: at(from), blockedTo: at(to) },
    ...{ priceMinor: 8500, currency: 'EUR', policySnapshot: {}, idempotencyKey: randomUUID() },
    ...changes,
  }) as Data;

const book = (from: string, to: string, changes?: object) =>
  inTenant((tx) => tx.appointment.create({ data: appointment(from, to, changes) }));
const held = { status: 'held', holdExpiresAt: at('08:00') };

const TAKEN = /23P01|appointments_no_overlap/;

describe('appointments_no_overlap', () => {
  /** Someone of their own for each test, so that they do not get in the way of others. */
  const person = async () => ({ staffId: await inTenant((tx) => addStaff(tx)) });

  it.each([
    ['confirmed', 'confirmed'],
    ['confirmed', 'held'],
    ['held', 'confirmed'],
    ['held', 'held'],
  ])('refuses: %s, then %s', async (first, second) => {
    const staff = await person();
    const data = (status: string) => ({ ...staff, ...(status === 'held' ? held : { status }) });
    await book('10:00', '11:00', data(first));
    for (const [from, to] of [
      ['10:00', '11:00'],
      ['10:59', '12:00'],
      ['09:00', '10:01'],
      ['10:15', '10:30'],
      ['09:00', '12:00'],
    ] as const) {
      await expect(book(from, to, data(second))).rejects.toThrow(TAKEN);
    }
  });

  it('counts the buffers', async () => {
    const staff = await person();
    await book('10:00', '11:00', { ...staff, blockedTo: at('11:15') });
    await expect(book('11:00', '12:00', staff)).rejects.toThrow(TAKEN);
    await expect(book('11:20', '12:00', { ...staff, blockedFrom: at('11:10') })).rejects.toThrow(
      TAKEN,
    );
    await book('11:20', '12:00', { ...staff, blockedFrom: at('11:15') });
  });

  it('allows one to start when another ends, and the same time for someone else', async () => {
    const staff = await person();
    await book('10:00', '11:00', staff);
    await book('11:00', '12:00', staff);
    await book('09:00', '10:00', staff);
    await book('10:00', '11:00', await person());
  });

  it('keeps one of 100 that are written at the same moment, without any lock of ours', async () => {
    const staff = await person();
    const count = () => inTenant((tx) => tx.appointment.count({ where: staff }));
    await Promise.allSettled(Array.from({ length: 100 }, () => book('10:00', '11:00', staff)));
    // Without our locks, PostgreSQL may have to end deadlocks, in rare cases all of them.
    expect(await count()).toBeLessThanOrEqual(1);
    await book('10:00', '11:00', staff).catch(() => undefined);
    expect(await count()).toBe(1);
  }, 60_000);

  it.each(['cancelled', 'expired', 'completed', 'no_show'])(
    'ignores one that is %s, which cannot come back once the time is taken',
    async (status) => {
      const staff = await person();
      const { id } = await book('10:00', '11:00', { ...staff, status });
      await book('10:00', '11:00', staff);
      const back = inTenant((tx) =>
        tx.appointment.update({ where: { id }, data: { status: 'confirmed' } }),
      );
      await expect(back).rejects.toThrow(TAKEN);
    },
  );

  it('refuses moving one onto another, by time or by person, and keeps the old time', async () => {
    const [staff, other] = [await person(), await person()];
    await book('10:00', '11:00', staff);
    const later = await book('12:00', '13:00', staff);
    const elsewhere = await book('10:30', '11:30', other);
    const move = (id: string, data: object) =>
      inTenant((tx) => tx.appointment.update({ where: { id }, data }));
    const times = { startsAt: at('10:30'), endsAt: at('11:30') };
    await expect(
      move(later.id, { ...times, blockedFrom: times.startsAt, blockedTo: times.endsAt }),
    ).rejects.toThrow(TAKEN);
    await expect(move(elsewhere.id, staff)).rejects.toThrow(TAKEN);
    const kept = await inTenant((tx) => tx.appointment.findUnique({ where: { id: later.id } }));
    expect(kept).toEqual(later);
  });
});

describe('appointments', () => {
  it.each([
    ['ends before it starts', { endsAt: at('09:00') }, /appointments_times/],
    ['takes no time', { endsAt: at('10:00') }, /appointments_times/],
    ['starts before its buffer', { blockedFrom: at('10:05') }, /appointments_times/],
    ['ends after its buffer', { blockedTo: at('10:55') }, /appointments_times/],
    ['is held forever', { status: 'held' }, /appointments_hold_expires/],
    ['has a negative price', { priceMinor: -1 }, /appointments_price_range/],
    ['has no real currency', { currency: 'eur' }, /appointments_currency_format/],
    ['has a raw token', { manageTokenHash: 'secret' }, /appointments_manage_token_hash_format/],
  ])('refuses one that %s', async (_name, changes, error) => {
    await expect(book('10:00', '11:00', changes)).rejects.toThrow(error);
  });

  it('are created once for each idempotency key', async () => {
    const idempotencyKey = randomUUID();
    await book('13:00', '14:00', { idempotencyKey, status: 'cancelled' });
    await expect(book('15:00', '16:00', { idempotencyKey })).rejects.toThrow(/[Uu]nique/);
  });

  it.each(['staffId', 'serviceId', 'customerId'] as const)(
    'refuse the %s of another business',
    async (name) => {
      const create = book('17:00', '18:00', { [name]: foreign[name] });
      await expect(create).rejects.toThrow(/[Ff]oreign key/);
    },
  );

  it('refuse events of another business', async () => {
    const data = appointment('10:00', '11:00', { tenantId: otherId, ...foreign });
    const { id } = await db.withTenant(otherId, (tx) => tx.appointment.create({ data }));
    const add = inTenant((tx) =>
      tx.appointmentEvent.create({
        data: { tenantId, appointmentId: id, type: 'created', actor: 'customer' },
      }),
    );
    await expect(add).rejects.toThrow(/[Ff]oreign key/);
  });
});

describe('customers', () => {
  const add = (data: object) =>
    inTenant((tx) => tx.customer.create({ data: { tenantId, name: 'Freja', ...data } }));

  it.each([
    ['an empty name', { name: '' }, /customers_name_length/],
    ['an email with capitals', { email: 'Freja@bookly.test' }, /customers_email_lower_case/],
    ['an empty email', { email: '' }, /customers_email_length/],
    ['an empty phone', { phone: '' }, /customers_phone_length/],
    ['endless notes', { notes: 'x'.repeat(2001) }, /customers_notes_length/],
  ])('refuse %s', async (_name, data, error) => {
    await expect(add(data)).rejects.toThrow(error);
  });

  it('have an email only once in a business, but may have none', async () => {
    const email = 'freja@bookly.test';
    await add({ email });
    await expect(add({ email })).rejects.toThrow(/[Uu]nique/);
    await add({});
    await add({});
    await db.withTenant(otherId, (tx) =>
      tx.customer.create({ data: { tenantId: otherId, name: 'Freja', email } }),
    );
  });
});

describe('deleting staff', () => {
  const remove = (id: string) => inTenant((tx) => tx.staff.deleteMany({ where: { id } }));

  it('is only possible for archived people, and takes their schedule along', async () => {
    const [active, archived] = await inTenant(async (tx) => {
      const ids = [await addStaff(tx), await addStaff(tx, tenantId, false)] as const;
      const hours = { tenantId, staffId: ids[1], startMin: 540, endMin: 600 };
      const day = at('00:00');
      await tx.workingHours.create({ data: { ...hours, weekday: 1 } });
      await tx.scheduleOverride.create({ data: { ...hours, date: day } });
      await tx.timeOff.create({
        data: { ...hours, startsOn: day, endsOn: day, status: 'approved' },
      });
      await tx.staffService.create({
        data: { tenantId, staffId: ids[1], serviceId: own.serviceId },
      });
      return ids;
    });
    expect(await remove(active)).toEqual({ count: 0 });
    expect(await remove(archived)).toEqual({ count: 1 });
    const left = await inTenant(async (tx) => {
      const where = { staffId: archived };
      return [
        ...[await tx.workingHours.count({ where }), await tx.scheduleOverride.count({ where })],
        ...[await tx.timeOff.count({ where }), await tx.staffService.count({ where })],
      ];
    });
    expect(left).toEqual([0, 0, 0, 0]);
  });

  it.each(['held', 'confirmed', 'completed', 'cancelled', 'expired', 'no_show'])(
    'is refused after an appointment that is %s',
    async (status) => {
      const staffId = await inTenant((tx) => addStaff(tx, tenantId, false));
      await book('10:00', '11:00', { ...held, staffId, status });
      await expect(remove(staffId)).rejects.toThrow(/[Ff]oreign key/);
    },
  );

  it('does not reach other businesses', async () => {
    const id = await db.withTenant(otherId, (tx) => addStaff(tx, otherId, false));
    expect(await remove(id)).toEqual({ count: 0 });
  });
});

it('a whole business can be deleted with its appointments', async () => {
  const id = randomUUID();
  const rows = await createTenant(id);
  const data = appointment('10:00', '11:00', { tenantId: id, ...rows });
  await db.withTenant(id, async (tx) => {
    const { id: appointmentId } = await tx.appointment.create({ data });
    await tx.appointmentEvent.create({
      data: { tenantId: id, appointmentId, type: 'created', actor: 'customer' },
    });
  });
  await migrator.tenant.delete({ where: { id } });
  expect(await migrator.appointment.count({ where: { tenantId: id } })).toBe(0);
});
