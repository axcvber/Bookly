import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  cancelByToken,
  createAppointment,
  createBusiness,
  createService,
  createStaff,
  findTimes,
  getBookingPage,
  getSetup,
  manageToken,
  moveByToken,
  previewBookingPage,
  previewTimes,
  setPublished,
  setServiceActive,
  setStaffActive,
  setStaffBookable,
  setWeeklyHours,
} from '../src/index.js';
import { at, cleanUp, database, DAY, db, linkSecret, newSalon, now } from './salon.js';

const users: string[] = [];
afterAll(async () => {
  await cleanUp();
  await database.cleanUp(users);
});

const code = (expected: string) => ({ code: expected });

/** As a new owner gets it: nothing in it, and not published. */
async function newBusiness() {
  const userId = await database.createUser();
  users.push(userId);
  const input = { name: 'Salon', timezone: 'UTC', currency: 'EUR' };
  const owner = { id: userId, email: 'owner@bookly.test' };
  const { id: tenantId, slug } = await createBusiness(db, owner, input);
  const actor = { tenantId, userId, now };
  const publish = (isPublished = true) => setPublished(db, actor, isPublished);
  return {
    ...{ tenantId, slug, actor, publish },
    setup: () => getSetup(db, tenantId),
    addService: async () =>
      (
        await createService(db, actor, {
          ...{ name: 'Haircut', description: null, categoryId: null, durationMin: 60 },
          ...{ bufferBeforeMin: 0, bufferAfterMin: 0, priceMinor: 8500, currency: 'EUR' },
        })
      ).id,
    addStaff: async (serviceIds: string[]) =>
      (await createStaff(db, actor, { name: 'Maren', title: null, membershipId: null, serviceIds }))
        .id,
  };
}

describe('publishing', () => {
  it('needs a service and someone who offers it at some time', async () => {
    const { setup, publish, addService, addStaff, actor } = await newBusiness();
    const refused = () => expect(publish()).rejects.toMatchObject(code('SETUP_INCOMPLETE'));
    expect(await setup()).toEqual({ isPublished: false, hasServices: false, hasStaff: false });
    await refused();
    const serviceId = await addService();
    expect(await setup()).toEqual({ isPublished: false, hasServices: true, hasStaff: false });
    await refused();
    // Someone who offers nothing does not help.
    await addStaff([]);
    await refused();

    const staffId = await addStaff([serviceId]);
    const ready = { isPublished: false, hasServices: true, hasStaff: true };
    const week = [{ weekday: 1, startMin: 540, endMin: 600 }];
    for (const [take, give] of [
      [
        () => setStaffBookable(db, actor, staffId, false),
        () => setStaffBookable(db, actor, staffId, true),
      ],
      [
        () => setStaffActive(db, actor, staffId, false),
        () => setStaffActive(db, actor, staffId, true),
      ],
      [
        () => setServiceActive(db, actor, serviceId, false),
        () => setServiceActive(db, actor, serviceId, true),
      ],
      [
        () => setWeeklyHours(db, actor, staffId, []),
        () => setWeeklyHours(db, actor, staffId, week),
      ],
    ] as const) {
      expect(await setup()).toEqual(ready);
      await take();
      expect((await setup()).hasStaff).toBe(false);
      await refused();
      await give();
    }
    expect(await publish()).toEqual({ ...ready, isPublished: true });
  });

  it('is written down once, and can always be undone', async () => {
    const { publish, addService, addStaff, actor, tenantId, setup } = await newBusiness();
    const serviceId = await addService();
    const staffId = await addStaff([serviceId]);
    await publish();
    await publish();
    await setStaffActive(db, actor, staffId, false);
    expect((await publish(false)).isPublished).toBe(false);
    await publish(false);
    expect((await setup()).isPublished).toBe(false);
    const entries = await db.withTenant(tenantId, (tx) =>
      tx.auditLogEntry.findMany({ where: { action: { contains: 'published' } } }),
    );
    expect(entries.map(({ action }) => action).toSorted()).toEqual([
      'business.published',
      'business.unpublished',
    ]);
  });
});

describe('while online booking is off', () => {
  it('customers see no services and no times, but the preview has them', async () => {
    const { slug, tenantId, addService, addStaff, publish } = await newBusiness();
    const serviceId = await addService();
    await addStaff([serviceId]);
    const query = { serviceId, from: DAY, to: DAY };
    const page = await getBookingPage(db, slug, now);
    expect(page).toMatchObject({ name: 'Salon', services: [], staff: [], categories: [] });
    await expect(findTimes(db, slug, query, now)).rejects.toMatchObject(code('ONLINE_BOOKING_OFF'));
    const preview = await previewBookingPage(db, tenantId, now);
    const times = await previewTimes(db, tenantId, query, now);
    expect(preview.services).toHaveLength(1);
    await publish();
    expect(await getBookingPage(db, slug, now)).toEqual(preview);
    expect(await findTimes(db, slug, query, now)).toEqual(times);
  });

  it('nobody books, but customers still move and cancel, and repeat a request', async () => {
    const salon = await newSalon();
    const actor = { ...salon.actor, now };
    const request = salon.request();
    const booked = await createAppointment(db, salon.context, request);
    await setPublished(db, actor, false);
    const again = salon.book({ startsAt: at('10:00').toISOString() });
    await expect(again).rejects.toMatchObject(code('ONLINE_BOOKING_OFF'));
    expect(await createAppointment(db, salon.context, request)).toEqual(booked);
    const token = manageToken(linkSecret, booked.id);
    const to = { startsAt: at('11:00').toISOString(), staffId: salon.staffId };
    await moveByToken(db, token, to, now);
    await cancelByToken(db, token, now);
    expect((await salon.find(booked.id)).status).toBe('cancelled');
  });

  it('switching it off waits for bookings, and none comes after it', async () => {
    const salon = await newSalon({ staff: 4 });
    const actor = { ...salon.actor, now };
    const customer = () => ({ name: 'Freja', email: `${randomUUID()}@bookly.test`, phone: null });
    const bookings = Array.from({ length: 20 }, (_, index) => {
      const staffId = salon.staffIds[index % 4] ?? null;
      const startsAt = at(['09:00', '10:00', '11:00'][index % 3] ?? '').toISOString();
      return salon.book({ staffId, startsAt, customer: customer() });
    });
    const all = Promise.allSettled(bookings);
    await setPublished(db, actor, false);
    const count = (await salon.all()).length;
    const results = await all;
    // What was committed before is all there ever is.
    expect(await salon.all()).toHaveLength(count);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(count);
    const reasons = results.flatMap((result) =>
      result.status === 'rejected' ? [(result.reason as { code?: string }).code] : [],
    );
    expect(new Set([...reasons, 'ONLINE_BOOKING_OFF', 'SLOT_TAKEN'])).toEqual(
      new Set(['ONLINE_BOOKING_OFF', 'SLOT_TAKEN']),
    );
  });
});
