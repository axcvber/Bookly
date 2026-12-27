import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addTestAppointment } from '../src/testing.js';
import { app, auth, db, disconnect, migrator } from './clients.js';

const tenantId: string = randomUUID();
let staffId: string;

beforeAll(async () => {
  staffId = await db.withTenant(tenantId, async (tx) => {
    await tx.tenant.create({
      data: {
        ...{ id: tenantId, name: 'Test', slug: `test-${tenantId}` },
        ...{ timezone: 'UTC', currency: 'EUR' },
      },
    });
    return (await tx.staff.create({ data: { tenantId, name: 'Maren', position: 1 } })).id;
  });
});
afterAll(async () => {
  await migrator.tenant.deleteMany({ where: { id: tenantId } });
  await disconnect();
});

const signals = () => auth.$queryRaw<{ event: string; payload: object; private: boolean }[]>`
  select event, payload, private from realtime.messages where topic = ${`calendar:${tenantId}`}`;

/** How many signals this causes. */
async function count(change: () => Promise<unknown>): Promise<number> {
  const before = (await signals()).length;
  await change();
  return (await signals()).length - before;
}

let hour = 0;
const add = (status: 'confirmed' | 'held' = 'confirmed') => {
  const startsAt = new Date(Date.UTC(2099, 0, 1, hour++));
  const endsAt = new Date(startsAt.getTime() + 45 * 60_000);
  return addTestAppointment(db, { tenantId, staffId, status, startsAt, endsAt });
};
const update = (id: string, data: object) =>
  db.withTenant(tenantId, (tx) => tx.appointment.update({ where: { id }, data }));

describe('an open calendar gets a signal', () => {
  it('when an appointment is added, moved or changes its status', async () => {
    expect(await count(() => add())).toBe(1);
    const { id } = await add();
    const later = new Date(Date.UTC(2099, 0, 2, 1));
    expect(await count(() => update(id, { endsAt: later, blockedTo: later }))).toBe(1);
    expect(await count(() => update(id, { status: 'cancelled' }))).toBe(1);
    const held = await add('held');
    expect(await count(() => update(held.id, { status: 'expired', holdExpiresAt: null }))).toBe(1);
  });

  it('when time off is added or removed', async () => {
    const day = new Date('2099-03-01');
    const data = { tenantId, staffId, startsOn: day, endsOn: day, status: 'approved' } as const;
    let id = '';
    expect(
      await count(async () => {
        ({ id } = await db.withTenant(tenantId, (tx) => tx.timeOff.create({ data })));
      }),
    ).toBe(1);
    expect(
      await count(() => db.withTenant(tenantId, (tx) => tx.timeOff.delete({ where: { id } }))),
    ).toBe(1);
  });

  it('once for a transaction with several changes', async () => {
    const [first, second] = [await add(), await add()];
    const both = () =>
      db.withTenant(tenantId, (tx) =>
        tx.appointment.updateMany({
          where: { id: { in: [first.id, second.id] } },
          data: { status: 'cancelled' },
        }),
      );
    expect(await count(both)).toBe(1);
  });

  it('but not for a change that was rolled back', async () => {
    const { id } = await add();
    const failing = () =>
      db
        .withTenant(tenantId, async (tx) => {
          await tx.appointment.update({ where: { id }, data: { status: 'cancelled' } });
          throw new Error('rolled back');
        })
        .catch(() => undefined);
    expect(await count(failing)).toBe(0);
  });

  it('that is private and says nothing about the appointment', async () => {
    await add();
    for (const signal of await signals()) {
      // Realtime adds the ID, which is the one of the message.
      expect(signal).toEqual({
        ...{ event: 'changed', private: true, payload: { id: expect.any(String) as string } },
      });
    }
  });
});

it('a signal that cannot be sent does not stop the change', async () => {
  const { id } = await add();
  // This role may not use Realtime.
  const change = () =>
    migrator.appointment.update({ where: { id }, data: { status: 'cancelled' } });
  expect(await count(change)).toBe(0);
  const saved = await db.withTenant(tenantId, (tx) => tx.appointment.findUnique({ where: { id } }));
  expect(saved?.status).toBe('cancelled');
});

describe('bookly_app', () => {
  const insert = (topic: string, isPrivate = true) => app.$executeRaw`
    insert into realtime.messages (topic, extension, event, private)
    values (${topic}, 'broadcast', 'changed', ${isPrivate})`;

  it('can only add private signals for calendars', async () => {
    await expect(insert(`calendar:${tenantId}`)).resolves.toBe(1);
    await expect(insert('something-else')).rejects.toThrow(/row-level security/);
    await expect(insert(`calendar:${tenantId}`, false)).rejects.toThrow(/row-level security/);
  });

  it('cannot read signals', async () => {
    await expect(app.$queryRaw`select id from realtime.messages`).rejects.toThrow(
      /permission denied/,
    );
  });
});
