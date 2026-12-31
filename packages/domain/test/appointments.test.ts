import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  canChange,
  cancelAppointment,
  confirmAppointment,
  createAppointment,
  hashToken,
  manageToken,
  MAX_HOLDS,
  MAX_UPCOMING,
  rescheduleAppointment,
  setPolicies,
  setServiceActive,
  settleAppointment,
  updateProfile,
  updateService,
} from '../src/index.js';
import { changeStatus } from '../src/appointment-states.js';
import { at, cleanUp, DAY, db, linkSecret, minutesLater, newSalon, now } from './salon.js';

afterAll(cleanUp);

const iso = (time: string, date = DAY) => at(time, date).toISOString();
const code = (expected: string) => ({ code: expected });
type Salon = Awaited<ReturnType<typeof newSalon>>;
/** What came of each: the status, or the code of the error. */
const outcomes = async (bookings: Promise<{ status: string }>[]) =>
  (await Promise.allSettled(bookings))
    .map((result) =>
      result.status === 'fulfilled'
        ? result.value.status
        : ((result.reason as { code?: string }).code ?? String(result.reason)),
    )
    .toSorted();

describe('booking', () => {
  it('stores the times with buffers, and copies price and policy', async () => {
    const salon = await newSalon({ buffer: 15 });
    const appointment = await salon.book();
    expect(appointment).toMatchObject({
      ...{ status: 'confirmed', source: 'page', staffId: salon.staffId, holdExpiresAt: null },
      ...{ startsAt: at('09:00'), endsAt: at('10:00') },
      ...{ blockedFrom: at('09:00'), blockedTo: at('10:15'), priceMinor: 8500, currency: 'EUR' },
      policySnapshot: {
        ...{ freeCancellationMin: 1440, customersCanReschedule: true },
        keepsLatePayment: true,
      },
    });
    const { serviceId, staffId } = salon;
    const data = { status: 'confirmed', serviceId, staffId, startsAt: iso('09:00') };
    expect(await salon.events(appointment.id)).toEqual([
      { type: 'created', actor: 'customer', data },
    ]);

    // What changes later does not reach it.
    const haircut = { ...salon.haircut, priceMinor: 9900, durationMin: 30 };
    await updateService(db, salon.actor, serviceId, haircut);
    const policies = { ...salon.policies, freeCancellationMin: 0, customersCanReschedule: false };
    await setPolicies(db, salon.actor, policies);
    expect(await salon.find(appointment.id)).toEqual(appointment);
  });

  it.each([
    ['between two start times', iso('09:10')],
    ['outside of working hours', iso('12:00')],
    ['that ends too late', iso('11:30')],
    ['in the past', iso('09:00', '2098-06-01')],
    ['too far ahead', iso('09:00', '2099-06-10')],
  ])('refuses a time %s', async (_name, startsAt) => {
    const salon = await newSalon();
    await expect(salon.book({ startsAt })).rejects.toMatchObject(code('SLOT_TAKEN'));
    expect(await salon.all()).toEqual([]);
    expect(await salon.customers()).toEqual([]);
  });

  it('accepts the same moment in another notation', async () => {
    const salon = await newSalon();
    const { startsAt } = await salon.book({ startsAt: `${DAY}T11:00:00+02:00` });
    expect(startsAt).toEqual(at('09:00'));
  });
});

describe('the customer', () => {
  const freja = { name: 'Freja', email: 'freja@bookly.test', phone: null };

  it('is found again by email, and strangers change nothing but a missing phone', async () => {
    const salon = await newSalon();
    await salon.book({ customer: freja });
    const again = { ...freja, name: 'Someone else', phone: '+45 1111' };
    await salon.book({ customer: again, startsAt: iso('10:00') });
    await salon.book({ customer: { ...freja, phone: '+45 2222' }, startsAt: iso('11:00') });
    expect(await salon.customers()).toMatchObject([{ ...freja, phone: '+45 1111' }]);
  });

  it('is created once when two first bookings arrive together', async () => {
    const salon = await newSalon({ staff: 3 });
    const bookings = salon.staffIds.map((staffId) => salon.book({ staffId, customer: freja }));
    expect(await outcomes(bookings)).toEqual(['confirmed', 'confirmed', 'confirmed']);
    expect(await salon.customers()).toHaveLength(1);
  });

  it('is not shared between businesses', async () => {
    const [one, two] = [await newSalon(), await newSalon()];
    await one.book({ customer: freja });
    await two.book({ customer: { ...freja, name: 'F.' } });
    expect(await two.customers()).toMatchObject([{ name: 'F.' }]);
  });
});

describe('the same request again', () => {
  it('returns the same appointment, one after another and all at once', async () => {
    const salon = await newSalon({ staff: 2 });
    const request = salon.request({ staffId: null });
    const first = await salon.book(request);
    expect(await salon.book(request)).toEqual(first);
    // Also for one person, where the time is taken by the request itself.
    for (const staffId of [null, salon.staffId]) {
      const other = salon.request({ staffId, startsAt: iso(staffId ? '11:00' : '10:00') });
      const parallel = await Promise.all(Array.from({ length: 5 }, () => salon.book(other)));
      expect(new Set(parallel.map(({ id }) => id)).size).toBe(1);
    }
    expect(await salon.all()).toHaveLength(3);
  });

  it('is refused when it asks for something else', async () => {
    const salon = await newSalon({ staff: 2 });
    const request = salon.request();
    await salon.book(request);
    for (const changes of [
      { startsAt: iso('10:00') },
      { staffId: salon.staffIds[1] ?? '' },
      { staffId: null },
      { customer: { ...request.customer, email: 'other@bookly.test' } },
    ]) {
      const again = salon.book({ ...request, ...changes });
      await expect(again).rejects.toMatchObject(code('IDEMPOTENCY_KEY_REUSED'));
    }
    expect(await salon.all()).toHaveLength(1);
  });

  it('is refused for another person at the same moment', async () => {
    const salon = await newSalon({ staff: 2 });
    const request = salon.request();
    const bookings = salon.staffIds.map((staffId) => salon.book({ ...request, staffId }));
    expect(await outcomes(bookings)).toEqual(['IDEMPOTENCY_KEY_REUSED', 'confirmed']);
  });

  it('means nothing to another business', async () => {
    const [one, two] = [await newSalon(), await newSalon()];
    const { idempotencyKey } = await one.book();
    expect((await two.book({ idempotencyKey })).tenantId).toBe(two.tenantId);
  });
});

describe('any available', () => {
  it('chooses who has the fewest appointments that day, then the first in the calendar', async () => {
    const salon = await newSalon({ staff: 3 });
    const [first = '', second = '', third = ''] = salon.staffIds;
    // Busy on another day, or cancelled: neither counts.
    await salon.book({ staffId: first, startsAt: iso('09:00', '2098-06-11') });
    const { id } = await salon.book({ staffId: first, startsAt: iso('09:00') });
    await cancelAppointment(db, { tenantId: salon.tenantId, actor: 'customer', now }, id);
    const book = async (time: string) =>
      (await salon.book({ staffId: null, startsAt: iso(time) })).staffId;
    expect(await book('09:00')).toBe(first);
    expect(await book('10:00')).toBe(second);
    expect(await book('11:00')).toBe(third);
    // All have one.
    expect(await book('10:00')).toBe(first);
    // Only these two are free then, and the third has fewer.
    expect(await book('09:00')).toBe(second);
    expect(await book('09:00')).toBe(third);
    await expect(book('09:00')).rejects.toMatchObject(code('SLOT_TAKEN'));
  });

  it('counts the day where the business is, also when the clocks change', async () => {
    // In 2098, New York changes on Sunday 9 March. The day starts at 05:00 in UTC.
    const early = new Date('2098-03-01T08:00:00Z');
    const salon = await newSalon({ staff: 2, timezone: 'America/New_York' });
    const [first = '', second = ''] = salon.staffIds;
    const book = (staffId: string | null, startsAt: string) =>
      salon.book({ staffId, startsAt }, { now: early });
    // Saturday 11:00 there, still in winter time.
    await book(first, '2098-03-08T16:00:00Z');
    // Sunday 09:00 there, in summer time.
    expect((await book(null, '2098-03-09T13:00:00Z')).staffId).toBe(first);
    expect((await book(null, '2098-03-09T14:00:00Z')).staffId).toBe(second);
  });
});

describe('at the same moment', () => {
  it('gives a time to one of ten, and says so to the others', async () => {
    const salon = await newSalon();
    const bookings = Array.from({ length: 10 }, () => salon.book());
    expect(await outcomes(bookings)).toEqual([...Array<string>(9).fill('SLOT_TAKEN'), 'confirmed']);
    expect(await salon.all()).toHaveLength(1);
  });

  it('shares any available between everyone who is free', async () => {
    const salon = await newSalon({ staff: 3 });
    const bookings = Array.from({ length: 6 }, () => salon.book({ staffId: null }));
    expect(await outcomes(bookings)).toEqual([
      ...Array<string>(3).fill('SLOT_TAKEN'),
      ...Array<string>(3).fill('confirmed'),
    ]);
    expect(new Set((await salon.all()).map(({ staffId }) => staffId)).size).toBe(3);
  });

  it('never waits forever when bookings overlap only partly', async () => {
    const salon = await newSalon();
    const times = ['09:00', '09:30', '10:00', '10:30', '09:30', '10:00'];
    const results = await outcomes(times.map((time) => salon.book({ startsAt: iso(time) })));
    // PostgreSQL would end a deadlock with another error.
    expect(new Set(results)).toEqual(new Set(['SLOT_TAKEN', 'confirmed']));
  });

  it('is refused by the constraint when a booking gets past the checks', async () => {
    const salon = await newSalon();
    const appointment = await salon.book();
    const { id: expired } = await salon.book({ startsAt: iso('10:00') }, { status: 'held' });
    const context = { tenantId: salon.tenantId, now: minutesLater(now, 11) };
    await settleAppointment(db, context, expired);
    // Written past the service, as a mistake in the code could do it.
    const { startsAt, endsAt, blockedFrom, blockedTo } = appointment;
    await db.withTenant(salon.tenantId, (tx) =>
      tx.appointment.update({
        where: { id: expired },
        data: { startsAt, endsAt, blockedFrom, blockedTo },
      }),
    );
    await expect(confirmAppointment(db, context, expired)).rejects.toMatchObject(
      code('SLOT_TAKEN'),
    );
  });

  it('keeps the time zone until the booking is done', async () => {
    const salon = await newSalon();
    const profile = {
      ...{ name: 'Salon', slug: `salon-${randomUUID()}`, timezone: 'Asia/Tokyo', currency: 'EUR' },
      ...{ accentColor: null, address: null, phone: null, contactEmail: null, country: null },
    };
    const [booked, changed] = await Promise.allSettled([
      salon.book(),
      updateProfile(db, { ...salon.actor, now }, profile),
    ]);
    // Whoever is first, never both: 09:00 in UTC is not free in Tokyo.
    expect([booked.status, changed.status].toSorted()).toEqual(['fulfilled', 'rejected']);
  });
});

describe('holds', () => {
  it('are replaced by a new booking once they ran out, without the worker', async () => {
    const salon = await newSalon();
    const hold = await salon.book({}, { status: 'held' });
    const early = salon.book({}, { now: minutesLater(now, 9) });
    await expect(early).rejects.toMatchObject(code('SLOT_TAKEN'));
    // Overlaps only partly.
    const late = await salon.book({ startsAt: iso('09:30') }, { now: minutesLater(now, 10) });
    expect(late.status).toBe('confirmed');
    expect((await salon.find(hold.id)).status).toBe('expired');
    expect((await salon.events(hold.id)).at(-1)).toEqual({
      ...{ type: 'expired', actor: 'system', data: { from: 'held' } },
    });
    // The payment arrives after all, but the time is gone.
    const context = { tenantId: salon.tenantId, now: minutesLater(now, 11) };
    await expect(confirmAppointment(db, context, hold.id)).rejects.toMatchObject(
      code('SLOT_TAKEN'),
    );
  });

  it('are confirmed once, also late when the time is still free', async () => {
    const salon = await newSalon();
    const { id } = await salon.book({}, { status: 'held' });
    const context = { tenantId: salon.tenantId, now: minutesLater(now, 10) };
    await settleAppointment(db, context, id);
    // Someone else held it as well in between, and let it run out.
    const other = await salon.book({}, { status: 'held', now: context.now });
    const later = { ...context, now: minutesLater(now, 21) };
    await Promise.all([1, 2].map(() => confirmAppointment(db, later, id)));
    expect((await salon.events(id)).map(({ type }) => type)).toEqual([
      ...['created', 'expired', 'confirmed'],
    ]);
    expect((await salon.find(other.id)).status).toBe('expired');
  });

  it('are settled only when they are due', async () => {
    const salon = await newSalon();
    const { id } = await salon.book({}, { status: 'held' });
    const { tenantId } = salon;
    const statusAt = async (moment: Date) => {
      await settleAppointment(db, { tenantId, now: moment }, id);
      return (await salon.find(id)).status;
    };
    expect(await statusAt(minutesLater(now, 9))).toBe('held');
    await confirmAppointment(db, { tenantId, now }, id);
    expect(await statusAt(minutesLater(now, 10))).toBe('confirmed');
    expect(await statusAt(at('09:59'))).toBe('confirmed');
    expect(await statusAt(at('10:00'))).toBe('completed');
    expect(await statusAt(at('10:00'))).toBe('completed');
    expect(await salon.events(id)).toHaveLength(3);
  });
});

describe('the states', () => {
  const states = ['held', 'confirmed', 'completed', 'cancelled', 'expired', 'no_show'] as const;
  const allowed = [
    ...['held>confirmed', 'held>expired', 'expired>confirmed', 'confirmed>cancelled'],
    ...['confirmed>completed', 'confirmed>no_show', 'completed>no_show'],
    ...['no_show>confirmed', 'no_show>completed'],
  ];

  it('change only as designed, each with one event', async () => {
    const salon = await newSalon();
    const { id } = await salon.book({}, { status: 'held' });
    const { tenantId } = salon;
    for (const from of states) {
      for (const to of states) {
        await db.withTenant(tenantId, (tx) =>
          tx.appointment.update({ where: { id }, data: { status: from } }),
        );
        const before = (await salon.events(id)).length;
        const change = db.withTenant(tenantId, (tx) =>
          changeStatus(tx, id, to, { actor: 'system', now }),
        );
        const isAllowed = allowed.includes(`${from}>${to}`);
        expect(canChange(from, to)).toBe(isAllowed);
        if (isAllowed || from === to) expect((await change).status).toBe(to);
        else await expect(change).rejects.toMatchObject(code('APPOINTMENT_NOT_CHANGEABLE'));
        expect((await salon.events(id)).length - before).toBe(isAllowed ? 1 : 0);
        expect((await salon.find(id)).status).toBe(isAllowed ? to : from);
      }
    }
  });
});

/** Changes one as the customer, unless told otherwise. */
const by = (salon: Salon, when = now, actor: 'customer' | `user:${string}` = 'customer') => ({
  ...{ tenantId: salon.tenantId, actor, now: when },
});
const limit = at('09:00', '2098-06-09');

describe('cancelling', () => {
  it.each([
    ['at the last free moment', limit, true],
    ['just after it', minutesLater(limit, 1), false],
    ['just before the start', minutesLater(at('09:00'), -1), false],
  ])('is possible for customers %s', async (_name, when, isFree) => {
    const salon = await newSalon();
    const { id } = await salon.book();
    const result = await cancelAppointment(db, by(salon, when), id);
    expect(result).toMatchObject({ isFree, appointment: { status: 'cancelled' } });
    // Again, much later: the answer is still the one from the first time.
    expect(await cancelAppointment(db, by(salon, at('11:00')), id)).toEqual(result);
    expect(await salon.events(id)).toHaveLength(2);
    expect(await salon.times()).toHaveLength(5);
  });

  it('is too late for customers once it started, but not for the business', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await expect(cancelAppointment(db, by(salon, at('09:00')), id)).rejects.toMatchObject(
      code('APPOINTMENT_NOT_CHANGEABLE'),
    );
    const user = `user:${salon.actor.userId}` as const;
    const { isFree } = await cancelAppointment(db, by(salon, at('09:00'), user), id);
    expect(isFree).toBe(true);
    expect((await salon.events(id)).at(-1)).toMatchObject({ type: 'cancelled', actor: user });
  });

  it('cannot reach another business', async () => {
    const [salon, other] = [await newSalon(), await newSalon()];
    const { id } = await other.book();
    const notFound = code('APPOINTMENT_NOT_FOUND');
    await expect(cancelAppointment(db, by(salon), id)).rejects.toMatchObject(notFound);
    const move = rescheduleAppointment(db, by(salon), id, { startsAt: at('10:00') });
    await expect(move).rejects.toMatchObject(notFound);
    await expect(confirmAppointment(db, by(salon), id)).rejects.toMatchObject(notFound);
    await expect(settleAppointment(db, by(salon), id)).rejects.toMatchObject(notFound);
    expect((await other.find(id)).status).toBe('confirmed');
  });
});

describe('moving', () => {
  it('keeps the length and price, may overlap the old time and can be repeated', async () => {
    const salon = await newSalon({ buffer: 15 });
    const booked = await salon.book();
    await updateService(db, salon.actor, salon.serviceId, { ...salon.haircut, durationMin: 120 });
    // Also after the service is no longer offered to others.
    await setServiceActive(db, salon.actor, salon.serviceId, false);
    const move = () =>
      rescheduleAppointment(db, by(salon, limit), booked.id, { startsAt: at('09:30') });
    const moved = await move();
    expect(moved).toEqual({
      ...booked,
      ...{ startsAt: at('09:30'), endsAt: at('10:30') },
      ...{ blockedFrom: at('09:30'), blockedTo: at('10:45') },
    });
    expect(await move()).toEqual(moved);
    const { staffId } = salon;
    expect((await salon.events(booked.id)).slice(1)).toEqual([
      {
        ...{ type: 'rescheduled', actor: 'customer' },
        data: {
          from: { staffId, startsAt: iso('09:00') },
          to: { staffId, startsAt: iso('09:30') },
        },
      },
    ]);
  });

  it('leaves everything as it was when the new time is taken', async () => {
    const salon = await newSalon();
    const booked = await salon.book();
    await salon.book({ startsAt: iso('10:30') });
    for (const time of ['10:00', '11:00', '15:00']) {
      const move = rescheduleAppointment(db, by(salon), booked.id, { startsAt: at(time) });
      await expect(move).rejects.toMatchObject(code('SLOT_TAKEN'));
    }
    expect(await salon.find(booked.id)).toEqual(booked);
    expect(await salon.events(booked.id)).toHaveLength(1);
  });

  it('can go to another person, and onto a hold that ran out', async () => {
    const salon = await newSalon({ staff: 2 });
    const [, second = ''] = salon.staffIds;
    const { id } = await salon.book();
    const hold = await salon.book({ staffId: second }, { status: 'held' });
    const move = (when: Date) =>
      rescheduleAppointment(db, by(salon, when), id, { startsAt: at('09:00'), staffId: second });
    await expect(move(now)).rejects.toMatchObject(code('SLOT_TAKEN'));
    expect((await move(minutesLater(now, 10))).staffId).toBe(second);
    expect((await salon.find(hold.id)).status).toBe('expired');
  });

  it('is up to the policy at the time of booking, for customers only', async () => {
    const strict = await newSalon({ policies: { customersCanReschedule: false } });
    const { id } = await strict.book();
    await setPolicies(db, strict.actor, { ...strict.policies, customersCanReschedule: true });
    const to = { startsAt: at('10:00') };
    const refused = code('APPOINTMENT_NOT_CHANGEABLE');
    await expect(rescheduleAppointment(db, by(strict), id, to)).rejects.toMatchObject(refused);
    const user = `user:${strict.actor.userId}` as const;
    expect(await rescheduleAppointment(db, by(strict, now, user), id, to)).toMatchObject(to);

    const salon = await newSalon();
    const booked = await salon.book();
    const late = by(salon, minutesLater(limit, 1));
    await expect(rescheduleAppointment(db, late, booked.id, to)).rejects.toMatchObject(refused);
    await cancelAppointment(db, by(salon), booked.id);
    await expect(rescheduleAppointment(db, by(salon), booked.id, to)).rejects.toMatchObject(
      refused,
    );
  });

  it('lets one of two win who want the same new time', async () => {
    const salon = await newSalon();
    const booked = [await salon.book(), await salon.book({ startsAt: iso('10:00') })];
    const moves = booked.map(({ id }) =>
      rescheduleAppointment(db, by(salon), id, { startsAt: at('11:00') }),
    );
    expect(await outcomes(moves)).toEqual(['SLOT_TAKEN', 'confirmed']);
  });
});

describe('one customer', () => {
  const customer = () => ({ name: 'Freja', email: `${randomUUID()}@bookly.test`, phone: null });
  /** 09:00 on one of the next days, so that all of them are free. */
  const onDay = (day: number) => ({ startsAt: iso('09:00', `2098-06-${10 + day}`) });
  const range = (count: number) => Array.from({ length: count }, (_, index) => index);

  it('has at most 2 holds at once, also with many requests together', async () => {
    // Different people, whose bookings do not wait for each other.
    const salon = await newSalon({ staff: 12 });
    const same = customer();
    const hold = (day: number, when = now) =>
      salon.book({ ...onDay(day), customer: same }, { status: 'held', now: when });
    const results = await outcomes(
      salon.staffIds.map((staffId, day) =>
        salon.book({ ...onDay(day), staffId, customer: same }, { status: 'held' }),
      ),
    );
    expect(results.filter((result) => result === 'held')).toHaveLength(MAX_HOLDS);
    expect(new Set(results)).toEqual(new Set(['held', 'TOO_MANY_BOOKINGS']));
    // Others can still book, and so can this one after the holds ran out.
    await salon.book({ ...onDay(15) }, { status: 'held' });
    await hold(16, minutesLater(now, 10));
  });

  it('has at most 10 upcoming appointments, in each business', async () => {
    const [salon, other] = [await newSalon(), await newSalon()];
    const same = customer();
    const results = await outcomes(
      range(14).map((day) => salon.book({ ...onDay(day), customer: same })),
    );
    expect(results.filter((result) => result === 'confirmed')).toHaveLength(MAX_UPCOMING);
    await other.book({ ...onDay(0), customer: same });
    const [first] = await salon.all();
    if (!first) throw new Error('Nothing was booked');
    const again = () => salon.book({ ...onDay(18), customer: same });
    await expect(again()).rejects.toMatchObject(code('TOO_MANY_BOOKINGS'));
    // Cancelled ones do not count, and neither does what the business books by hand.
    await cancelAppointment(db, by(salon), first.id);
    await again();
    await db.withTenant(salon.tenantId, (tx) =>
      tx.appointment.updateMany({ where: { status: 'confirmed' }, data: { source: 'dashboard' } }),
    );
    await salon.book({ ...onDay(19), customer: same });
  });

  it('gets the same answer for the same request, also at the limit', async () => {
    const salon = await newSalon();
    const same = customer();
    const request = salon.request({ ...onDay(0), customer: same });
    const context = { ...salon.context, status: 'held' } as const;
    const first = await createAppointment(db, context, request);
    await salon.book({ ...onDay(1), customer: same }, { status: 'held' });
    expect(await createAppointment(db, context, request)).toEqual(first);
  });
});

describe('the link to manage it', () => {
  it('is always the same for one appointment, and only its hash is stored', async () => {
    const salon = await newSalon();
    const [one, two] = [await salon.book(), await salon.book({ startsAt: iso('10:00') })];
    const token = manageToken(linkSecret, one.id);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(manageToken(linkSecret, one.id)).toBe(token);
    expect(manageToken(linkSecret, two.id)).not.toBe(token);
    expect(manageToken(`${linkSecret}!`, one.id)).not.toBe(token);
    expect(one.manageTokenHash).toBe(hashToken(token));
    expect(JSON.stringify([one, await salon.events(one.id)])).not.toContain(token);
  });

  it('keeps names, emails and phones out of the events', async () => {
    const salon = await newSalon();
    const customer = { name: 'Freja Lund', email: 'freja@bookly.test', phone: '+45 1234' };
    const { id } = await salon.book({ customer });
    await rescheduleAppointment(db, by(salon), id, { startsAt: at('10:00') });
    await cancelAppointment(db, by(salon), id);
    const events = JSON.stringify(await salon.events(id));
    for (const value of Object.values(customer)) expect(events).not.toContain(value);
  });
});
