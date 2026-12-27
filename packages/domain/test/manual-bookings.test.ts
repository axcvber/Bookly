import type { ManualBookingInput } from '@bookly/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  addTimeOff,
  bookManually,
  cancelManually,
  confirmAppointment,
  createAppointment,
  findManualTimes,
  listBookingChoices,
  markNoShow,
  moveManually,
  searchCustomers,
  setPolicies,
  setPublished,
  setServiceActive,
  setStaffActive,
  setStaffBookable,
  undoNoShow,
} from '../src/index.js';
import {
  at,
  cleanUp,
  DAY,
  database,
  db,
  linkSecret,
  minutesLater,
  newSalon,
  now,
} from './salon.js';

afterAll(cleanUp);

type Salon = Awaited<ReturnType<typeof newSalon>>;
const code = (expected: string) => ({ code: expected });
const wholeDay = { startMin: null, endMin: null, reason: null };

const by = ({ actor }: Salon, when = now) => ({ ...actor, now: when, linkSecret });
const input = (salon: Salon, changes: Partial<ManualBookingInput> = {}): ManualBookingInput => ({
  ...{ serviceId: salon.serviceId, staffId: salon.staffId, date: DAY, startMin: 540 },
  customer: { name: 'Freja', email: null, phone: null },
  ...{ price: { minor: 8500, currency: 'EUR' }, isOutsideAccepted: false },
  idempotencyKey: randomUUID(),
  ...changes,
});
const book = (salon: Salon, changes: Partial<ManualBookingInput> = {}, when = now) =>
  bookManually(db, by(salon, when), input(salon, changes));
const move = (salon: Salon, id: string, changes: object, when = now) =>
  moveManually(db, by(salon, when), id, {
    ...{ staffId: salon.staffId, date: DAY, startMin: 540, isOutsideAccepted: false },
    ...changes,
  });

/** The same salon, seen by the person at this index, who has the role staff. */
async function asStaff(salon: Salon, index = 0): Promise<Salon> {
  const { tenantId } = salon;
  const userId = await database.createUser();
  await db.withTenant(tenantId, async (tx) => {
    const member = await tx.membership.create({
      data: { tenantId, userId, email: `${userId}@bookly.test`, role: 'staff' },
    });
    await tx.staff.update({
      where: { id: salon.staffIds[index] ?? '' },
      data: { membershipId: member.id },
    });
  });
  return { ...salon, actor: { tenantId, userId } };
}

describe('booking by hand', () => {
  it('stores it like every other, with who did it and without names in the events', async () => {
    const salon = await newSalon({ buffer: 15 });
    const appointment = await book(salon);
    expect(appointment).toMatchObject({
      ...{ status: 'confirmed', source: 'dashboard', priceMinor: 8500, holdExpiresAt: null },
      ...{ startsAt: at('09:00'), endsAt: at('10:00'), blockedTo: at('10:15') },
      policySnapshot: { freeCancellationMin: 1440 },
    });
    expect(appointment.manageTokenHash).toMatch(/^[0-9a-f]{64}$/);
    const events = await salon.events(appointment.id);
    expect(events).toMatchObject([{ type: 'created', actor: `user:${salon.actor.userId}` }]);
    expect(JSON.stringify(events)).not.toContain('Freja');
  });

  it('has none of the limits for customers', async () => {
    const salon = await newSalon();
    const policies = { ...salon.policies, minNoticeMin: 10_080, maxDaysAhead: 7 };
    await setPolicies(db, salon.actor, policies);
    await setStaffBookable(db, salon.actor, salon.staffId, false);
    await setPublished(db, by(salon), false);
    const customer = { name: 'Freja', email: 'freja@bookly.test', phone: null };
    // More than the 10 that one customer may book online.
    for (let index = 0; index < 11; index++) {
      const day = new Date(at('00:00').getTime() + index * 86_400_000).toISOString();
      await book(salon, { customer, date: day.slice(0, 10) });
    }
    expect(await salon.all()).toHaveLength(11);
    expect(await salon.customers()).toHaveLength(1);
  });

  it('is refused for archived people and services, others, and an old price', async () => {
    const salon = await newSalon({ staff: 2 });
    const other = await newSalon();
    const unable = await salon.addStaff([]);
    const refused = (changes: Partial<ManualBookingInput>, expected: string) =>
      expect(book(salon, changes)).rejects.toMatchObject(code(expected));
    await refused({ staffId: unable }, 'STAFF_NOT_FOUND');
    await refused({ staffId: other.staffId }, 'STAFF_NOT_FOUND');
    await refused({ serviceId: other.serviceId }, 'SERVICE_NOT_FOUND');
    await refused({ price: { minor: 1, currency: 'EUR' } }, 'PRICE_CHANGED');
    await setStaffActive(db, salon.actor, salon.staffId, false);
    await refused({}, 'STAFF_NOT_FOUND');
    await setServiceActive(db, salon.actor, salon.serviceId, false);
    await refused({ staffId: salon.staffIds[1] ?? '' }, 'SERVICE_NOT_FOUND');
    expect(await salon.all()).toEqual([]);
    expect(await salon.customers()).toEqual([]);
  });

  it('is only possible from now on, where the business is', async () => {
    const salon = await newSalon({ timezone: 'Pacific/Kiritimati' });
    // 09:30 on the next day there.
    const when = minutesLater(at('19:30'), 0.5);
    const tomorrow = '2098-06-11';
    await expect(book(salon, {}, when)).rejects.toMatchObject(code('DATE_IN_PAST'));
    const early = book(salon, { date: tomorrow, startMin: 569, isOutsideAccepted: true }, when);
    await expect(early).rejects.toMatchObject(code('TIME_IN_PAST'));
    // Someone who walks in this minute.
    const same = input(salon, { date: tomorrow, startMin: 570 });
    const { id, startsAt } = await bookManually(db, by(salon, when), same);
    expect(startsAt).toEqual(at('19:30'));
    // Sent again after a lost answer, when it has started.
    const later = by(salon, minutesLater(when, 5));
    expect((await bookManually(db, later, same)).id).toBe(id);
    const back = move(salon, id, { date: tomorrow, startMin: 540 }, when);
    await expect(back).rejects.toMatchObject(code('TIME_IN_PAST'));
  });

  it('asks outside the working time, and is never on top of another one', async () => {
    const salon = await newSalon({ buffer: 15 });
    const outside = code('OUTSIDE_WORKING_TIME');
    // It ends in time, but its buffer does not.
    await expect(book(salon, { startMin: 660 })).rejects.toMatchObject(outside);
    await expect(book(salon, { startMin: 1410 })).rejects.toMatchObject(outside);
    const late = await book(salon, { startMin: 1410, isOutsideAccepted: true });
    expect(late.endsAt).toEqual(at('00:30', '2098-06-11'));
    const early = { date: '2098-06-11', startMin: 30, isOutsideAccepted: true };
    await expect(book(salon, early)).rejects.toMatchObject(code('SLOT_TAKEN'));
    await book(salon, { ...early, startMin: 45 });

    await addTimeOff(db, by(salon), salon.staffId, { startsOn: DAY, endsOn: DAY, ...wholeDay });
    await expect(book(salon)).rejects.toMatchObject(outside);
    await book(salon, { isOutsideAccepted: true });
  });

  it('knows the clock on the days when it changes', async () => {
    const salon = await newSalon({ timezone: 'Europe/Copenhagen' });
    const night = { startMin: 150, isOutsideAccepted: true };
    const skipped = book(salon, { ...night, date: '2099-03-29' });
    await expect(skipped).rejects.toMatchObject(code('TIME_DOES_NOT_EXIST'));
    // 02:30 comes twice. It is the first one.
    const { startsAt } = await book(salon, { ...night, date: '2098-10-26' });
    expect(startsAt.toISOString()).toBe('2098-10-26T00:30:00.000Z');
  });

  it('replaces a hold that ran out, but not one that still counts', async () => {
    const salon = await newSalon();
    const held = await salon.book({}, { status: 'held' });
    await expect(book(salon)).rejects.toMatchObject(code('SLOT_TAKEN'));
    await book(salon, {}, minutesLater(now, 10));
    expect((await salon.find(held.id)).status).toBe('expired');
  });
});

describe('the same request again', () => {
  it('is one appointment, also all at once', async () => {
    const salon = await newSalon();
    const same = input(salon);
    const all = await Promise.all(
      Array.from({ length: 10 }, () => bookManually(db, by(salon), same)),
    );
    expect(new Set(all.map(({ id }) => id)).size).toBe(1);
    expect(await salon.all()).toHaveLength(1);
    // Someone without an email is saved once, too.
    expect(await salon.customers()).toHaveLength(1);
    for (const changes of [
      { startMin: 600 },
      { customer: { name: 'Someone else', email: null, phone: null } },
    ]) {
      const other = bookManually(db, by(salon), { ...same, ...changes });
      await expect(other).rejects.toMatchObject(code('IDEMPOTENCY_KEY_REUSED'));
    }
  });
});

it('100 people at once, online and by hand, get one appointment for one time', async () => {
  const salon = await newSalon();
  const results = await Promise.allSettled(
    Array.from({ length: 100 }, (_, index) =>
      index % 2
        ? book(salon, { isOutsideAccepted: true })
        : createAppointment(db, salon.context, salon.request()),
    ),
  );
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  const reasons = results.flatMap((result) =>
    result.status === 'rejected' ? [(result.reason as { code?: string }).code] : [],
  );
  expect(new Set(reasons)).toEqual(new Set(['SLOT_TAKEN']));
  expect(await salon.all()).toHaveLength(1);
}, 30_000);

describe('the customer', () => {
  it('is someone saved, by ID or email, and keeps the name', async () => {
    const salon = await newSalon();
    const freja = { name: 'Freja', email: 'freja@bookly.test', phone: null };
    const { customerId } = await book(salon, { customer: freja });
    const typed = { name: 'F.', email: 'freja@bookly.test', phone: '+45 12 34' };
    expect((await book(salon, { customer: typed, startMin: 600 })).customerId).toBe(customerId);
    const chosen = await book(salon, { customer: { id: customerId }, startMin: 660 });
    expect(chosen.customerId).toBe(customerId);
    expect(await salon.customers()).toMatchObject([{ name: 'Freja', phone: '+45 12 34' }]);

    const other = await newSalon();
    const foreign = book(other, { customer: { id: customerId } });
    await expect(foreign).rejects.toMatchObject(code('CUSTOMER_NOT_FOUND'));
  });

  it('is found by name, phone and email, and nothing in it is a wildcard', async () => {
    const salon = await newSalon();
    const add = (startMin: number, name: string, email: string | null, phone: string | null) =>
      book(salon, { startMin, isOutsideAccepted: true, customer: { name, email, phone } });
    await add(540, 'Freja Lund', 'fl@bookly.test', '+45 12 34 56 78');
    await add(600, 'Åse 100%', null, null);
    const names = async (query: string, seenBy = salon) =>
      (await searchCustomers(db, seenBy.actor, query)).map(({ name }) => name);
    expect(await names('LUND')).toEqual(['Freja Lund']);
    expect(await names('4512-3456')).toEqual(['Freja Lund']);
    expect(await names('fl@')).toEqual(['Freja Lund']);
    expect(await names('åse')).toEqual(['Åse 100%']);
    expect(await names('0%')).toEqual(['Åse 100%']);
    expect(await names('__')).toEqual([]);
    expect(await names('()')).toEqual([]);
    expect(await names('Lund', await newSalon())).toEqual([]);
  });
});

describe('moving by hand', () => {
  it('keeps length and price, may overlap itself, and can be repeated', async () => {
    const salon = await newSalon({ staff: 2, buffer: 15 });
    const { id } = await book(salon);
    expect(await move(salon, id, { startMin: 570 })).toMatchObject({
      ...{ startsAt: at('09:30'), endsAt: at('10:30'), blockedTo: at('10:45'), priceMinor: 8500 },
    });
    await move(salon, id, { startMin: 570 });
    const staffId = salon.staffIds[1] ?? '';
    expect((await move(salon, id, { staffId })).staffId).toBe(staffId);
    expect((await salon.events(id)).map(({ type }) => type)).toEqual([
      ...['created', 'rescheduled', 'rescheduled'],
    ]);
  });

  it('has the same rules as booking, and leaves it where it was', async () => {
    const salon = await newSalon();
    const unable = await salon.addStaff([]);
    const { id } = await book(salon);
    await book(salon, { startMin: 600 });
    const refused = (changes: object, expected: string) =>
      expect(move(salon, id, changes)).rejects.toMatchObject(code(expected));
    await refused({ startMin: 630 }, 'SLOT_TAKEN');
    await refused({ startMin: 780 }, 'OUTSIDE_WORKING_TIME');
    await refused({ date: '2098-06-01' }, 'DATE_IN_PAST');
    await refused({ staffId: unable }, 'STAFF_NOT_FOUND');
    expect((await salon.find(id)).startsAt).toEqual(at('09:00'));
    await move(salon, id, { startMin: 780, isOutsideAccepted: true });
    await cancelManually(db, by(salon), id);
    await refused({ startMin: 660 }, 'APPOINTMENT_NOT_CHANGEABLE');
  });
});

describe('a no-show', () => {
  it('is only possible from the start on, and gives the time back', async () => {
    const salon = await newSalon();
    const { id } = await book(salon);
    const early = markNoShow(db, by(salon, minutesLater(at('09:00'), -1)), id);
    await expect(early).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
    await markNoShow(db, by(salon, at('09:00')), id);
    await markNoShow(db, by(salon, at('09:00')), id);
    expect(await salon.events(id)).toHaveLength(2);
    expect((await book(salon, { startMin: 545 }, at('09:05'))).status).toBe('confirmed');
  });

  it('can be undone: it needs its time again until it is over', async () => {
    const salon = await newSalon();
    const { id } = await book(salon);
    await markNoShow(db, by(salon, at('09:10')), id);
    await undoNoShow(db, by(salon, at('09:15')), id);
    expect((await salon.find(id)).status).toBe('confirmed');
    await undoNoShow(db, by(salon, at('09:15')), id);

    await markNoShow(db, by(salon, at('09:20')), id);
    await undoNoShow(db, by(salon, at('10:00')), id);
    expect((await salon.find(id)).status).toBe('completed');
    await cancelManually(db, by(salon), (await book(salon, { startMin: 600 })).id);
  });

  it('stays one while someone else has its time', async () => {
    const salon = await newSalon();
    const { id } = await book(salon);
    await markNoShow(db, by(salon, at('09:05')), id);
    await book(salon, { startMin: 550 }, at('09:06'));
    const undo = undoNoShow(db, by(salon, at('09:10')), id);
    await expect(undo).rejects.toMatchObject(code('SLOT_TAKEN'));
    expect((await salon.find(id)).status).toBe('no_show');
  });

  it('is not undone by a payment, and nothing else can be undone', async () => {
    const salon = await newSalon();
    const { id } = await book(salon);
    await markNoShow(db, by(salon, at('09:05')), id);
    const paid = confirmAppointment(db, { tenantId: salon.tenantId, now: at('09:10') }, id);
    await expect(paid).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
    const cancelled = await book(salon, { startMin: 600 });
    await cancelManually(db, by(salon), cancelled.id);
    const undo = undoNoShow(db, by(salon), cancelled.id);
    await expect(undo).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
  });
});

describe('people with the role staff', () => {
  it('only change appointments with themselves', async () => {
    const salon = await newSalon({ staff: 2 });
    const maren = await asStaff(salon);
    const sorenId = salon.staffIds[1] ?? '';
    const his = await book(salon, { staffId: sorenId });
    const hers = await book(maren);
    const missing = code('APPOINTMENT_NOT_FOUND');
    const later = by(maren, at('09:05'));
    await expect(cancelManually(db, later, his.id)).rejects.toMatchObject(missing);
    await expect(markNoShow(db, later, his.id)).rejects.toMatchObject(missing);
    await expect(undoNoShow(db, later, his.id)).rejects.toMatchObject(missing);
    await expect(move(maren, his.id, {})).rejects.toMatchObject(missing);
    const notAllowed = code('ROLE_NOT_ALLOWED');
    await expect(book(maren, { staffId: sorenId })).rejects.toMatchObject(notAllowed);
    await expect(move(maren, hers.id, { staffId: sorenId })).rejects.toMatchObject(notAllowed);
    const query = { serviceId: salon.serviceId, staffId: sorenId, from: DAY, to: DAY };
    await expect(findManualTimes(db, by(maren), query)).rejects.toMatchObject(notAllowed);
    expect((await salon.find(his.id)).status).toBe('confirmed');
    await markNoShow(db, later, hers.id);
    await undoNoShow(db, later, hers.id);
    await cancelManually(db, later, hers.id);
  });

  it('only find and book customers of their own, and see no email', async () => {
    const salon = await newSalon({ staff: 2 });
    const maren = await asStaff(salon);
    const sorenId = salon.staffIds[1] ?? '';
    const person = (name: string) => ({ name, email: `${name}@bookly.test`, phone: null });
    const his = await book(salon, { staffId: sorenId, customer: person('freja') });
    const hers = await book(salon, { customer: person('frida') });
    expect(await searchCustomers(db, salon.actor, 'fr')).toHaveLength(2);
    expect(await searchCustomers(db, maren.actor, 'fr')).toEqual([
      { id: hers.customerId, name: 'frida', phone: null },
    ]);
    expect(await searchCustomers(db, maren.actor, 'frida@bookly')).toEqual([]);
    const at10 = { startMin: 600 };
    const foreign = book(maren, { ...at10, customer: { id: his.customerId } });
    await expect(foreign).rejects.toMatchObject(code('CUSTOMER_NOT_FOUND'));
    await book(maren, { ...at10, customer: { id: hers.customerId } });
  });

  it('only get themselves to choose from', async () => {
    const salon = await newSalon({ staff: 2 });
    const all = await listBookingChoices(db, salon.actor);
    expect(all.staff.map(({ id }) => id)).toEqual(salon.staffIds);
    expect(all.services).toMatchObject([{ id: salon.serviceId, staffIds: salon.staffIds }]);
    const own = await listBookingChoices(db, (await asStaff(salon)).actor);
    expect(own.staff.map(({ id }) => id)).toEqual([salon.staffId]);
    expect(own.services[0]?.staffIds).toEqual([salon.staffId]);
  });
});

it('suggests free times without the limits for customers, and its own when it moves', async () => {
  const salon = await newSalon();
  await setPolicies(db, salon.actor, { ...salon.policies, minNoticeMin: 10_080, maxDaysAhead: 7 });
  const { id } = await book(salon, { startMin: 600 });
  const times = async (query: { serviceId: string } | { appointmentId: string }, when = now) =>
    (
      await findManualTimes(db, by(salon, when), {
        ...{ serviceId: undefined, appointmentId: undefined, ...query },
        ...{ staffId: salon.staffId, from: DAY, to: DAY },
      })
    ).times.map((time) => time.slice(11, 16));
  const { serviceId } = salon;
  expect(await times({ serviceId })).toEqual(['09:00', '11:00']);
  expect(await times({ serviceId }, at('09:01'))).toEqual(['11:00']);
  expect(await times({ appointmentId: id })).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00']);
});
