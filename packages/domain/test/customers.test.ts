import { randomUUID } from 'node:crypto';
import { ERASED_CUSTOMER_NAME, type ManualBookingInput } from '@bookly/shared';
import { afterAll, describe, expect, it } from 'vitest';
import {
  bookManually,
  cancelAppointment,
  createAppointment,
  eraseCustomer,
  exportCustomer,
  getCustomer,
  getManagedAppointment,
  listCustomers,
  manageToken,
  markNoShow,
  moveManually,
  searchCustomers,
  setCustomerNotes,
  setReminders,
  updateCustomer,
} from '../src/index.js';
import { at, cleanUp, DAY, db, linkSecret, minutesLater, newSalon, now } from './salon.js';

afterAll(cleanUp);

type Salon = Awaited<ReturnType<typeof newSalon>>;
const code = (expected: string) => ({ code: expected });
const actorOf = ({ actor }: Salon, when = now) => ({ ...actor, now: when });
const freja = { name: 'Freja Lund', email: 'freja@bookly.test', phone: '+45 20 30 40 50' };
const later = minutesLater(at('12:00'), 60);

const manual = (salon: Salon, customer: ManualBookingInput['customer'], startMin = 600) => ({
  ...{ serviceId: salon.serviceId, staffId: salon.staffId, date: DAY, startMin, customer },
  ...{ price: { minor: 8500, currency: 'EUR' }, isOutsideAccepted: false },
  idempotencyKey: randomUUID(),
});
const emailsOf = ({ tenantId }: Salon, appointmentId: string) =>
  db.withTenant(tenantId, (tx) =>
    tx.notification.findMany({
      where: { appointmentId, membershipId: null },
      orderBy: { sendAt: 'asc' },
    }),
  );
/** As if the worker had sent everything. */
const sendAll = ({ tenantId }: Salon) =>
  db.withTenant(tenantId, (tx) =>
    tx.notification.updateMany({
      where: { tenantId, status: 'pending', type: { not: 'reminder' } },
      data: { status: 'sent', sentAt: now },
    }),
  );
const cancel = ({ tenantId }: Salon, id: string) =>
  cancelAppointment(db, { tenantId, actor: 'customer', now }, id);
/** Every row of the business that could say who someone was, as text. */
const everything = ({ tenantId }: Salon) =>
  db.withTenant(tenantId, async (tx) =>
    JSON.stringify([
      await tx.customer.findMany(),
      await tx.appointment.findMany(),
      await tx.appointmentEvent.findMany(),
      await tx.notification.findMany(),
      await tx.auditLogEntry.findMany(),
    ]),
  );

describe('the list', () => {
  it('has the next and last appointment and the no-shows, by name', async () => {
    const salon = await newSalon();
    const first = await salon.book({ customer: freja });
    await salon.book({ customer: freja, startsAt: at('10:00').toISOString() });
    await salon.book({
      customer: { name: 'anna', email: 'anna@bookly.test', phone: null },
      startsAt: at('11:00').toISOString(),
    });
    const list = (when: Date) => listCustomers(db, actorOf(salon, when), { query: '', offset: 0 });

    const before = await list(now);
    expect(before).toMatchObject({ timezone: 'UTC', today: '2098-06-02', hasMore: false });
    expect(before.customers).toMatchObject([
      { name: 'anna', nextAt: at('11:00').toISOString(), lastAt: null, noShows: 0 },
      { ...freja, nextAt: at('09:00').toISOString(), lastAt: null, noShows: 0 },
    ]);

    await markNoShow(db, actorOf(salon, at('09:30')), first.id);
    const [, after] = (await list(later)).customers;
    // A no-show was not a visit.
    expect(after).toMatchObject({
      ...{ nextAt: null, lastAt: at('10:00').toISOString(), noShows: 1 },
    });
  });

  it('searches as text, and never in another business', async () => {
    const [salon, other] = [await newSalon(), await newSalon()];
    await salon.book({ customer: freja });
    const names = async (where: Salon, query: string) =>
      (await listCustomers(db, actorOf(where), { query, offset: 0 })).customers.map(
        ({ name }) => name,
      );
    for (const query of ['LUND', 'freja@', '20304', '+45 2030', '']) {
      expect(await names(salon, query)).toEqual(['Freja Lund']);
      expect(await names(other, query)).toEqual([]);
    }
    for (const query of ['%', '_', '999', "' or 1=1"])
      expect(await names(salon, query)).toEqual([]);
  });

  it('comes in pages', async () => {
    const salon = await newSalon();
    await db.withTenant(salon.tenantId, (tx) =>
      tx.customer.createMany({
        data: Array.from({ length: 51 }, (_, index) => ({
          ...{ tenantId: salon.tenantId, name: `Guest ${String(index).padStart(2, '0')}` },
        })),
      }),
    );
    const first = await listCustomers(db, actorOf(salon), { query: '', offset: 0 });
    expect([first.customers.length, first.hasMore]).toEqual([50, true]);
    const second = await listCustomers(db, actorOf(salon), { query: '', offset: 50 });
    expect(second.customers.map(({ name }) => name)).toEqual(['Guest 50']);
    expect(second.hasMore).toBe(false);
  });
});

/** Freja with one appointment. */
async function withFreja() {
  const salon = await newSalon();
  const appointment = await salon.book({ customer: freja });
  return { salon, appointment, id: appointment.customerId };
}

describe('one customer', () => {
  it('has a history with what is coming up first', async () => {
    const { salon, appointment, id } = await withFreja();
    const cancelled = await salon.book({
      customer: freja,
      startsAt: at('10:00').toISOString(),
    });
    await cancel(salon, cancelled.id);
    const found = await getCustomer(db, actorOf(salon), id);
    expect(found).toMatchObject({
      ...{ ...freja, notes: null, hasMorePast: false },
      counts: { appointments: 2, cancelled: 1, noShows: 0 },
      upcoming: [
        {
          ...{ id: appointment.id, status: 'confirmed', service: 'Haircut', staff: 'Maren' },
          ...{ priceMinor: 8500, paidMinor: 0, currency: 'EUR' },
        },
      ],
      past: [{ id: cancelled.id, status: 'cancelled' }],
    });
    const after = await getCustomer(db, actorOf(salon, later), id);
    expect([after.upcoming.length, after.past.length]).toEqual([0, 2]);
  });

  it('does not exist in another business', async () => {
    const { id } = await withFreja();
    const other = actorOf(await newSalon());
    const missing = code('CUSTOMER_NOT_FOUND');
    await expect(getCustomer(db, other, id)).rejects.toMatchObject(missing);
    await expect(updateCustomer(db, other, id, freja)).rejects.toMatchObject(missing);
    await expect(setCustomerNotes(db, other, id, 'x')).rejects.toMatchObject(missing);
    await expect(exportCustomer(db, other, id)).rejects.toMatchObject(missing);
    await expect(eraseCustomer(db, other, id)).rejects.toMatchObject(missing);
  });

  it('can be changed, but not to the email of someone else', async () => {
    const { salon, id } = await withFreja();
    await salon.book({
      customer: { name: 'Anna', email: 'anna@bookly.test', phone: null },
      startsAt: at('10:00').toISOString(),
    });
    const change = (input: Partial<typeof freja>) =>
      updateCustomer(db, actorOf(salon), id, { ...freja, ...input });
    await change({ name: 'Freja Holm', phone: '+45 99 99 99 99' });
    await setCustomerNotes(db, actorOf(salon), id, 'Likes tea');
    await expect(change({ email: 'anna@bookly.test' })).rejects.toMatchObject(
      code('CUSTOMER_EMAIL_TAKEN'),
    );
    expect(await getCustomer(db, actorOf(salon), id)).toMatchObject({
      ...{ name: 'Freja Holm', phone: '+45 99 99 99 99', email: freja.email, notes: 'Likes tea' },
    });
    const audit = await db.withTenant(salon.tenantId, (tx) =>
      tx.auditLogEntry.findMany({ where: { action: 'customer.changed' } }),
    );
    expect(audit.map(({ data }) => data)).toEqual([
      { fields: ['name', 'phone'] },
      { fields: ['notes'] },
    ]);
  });

  it('gets reminders with the first email address, once', async () => {
    const salon = await newSalon();
    await setReminders(db, salon.actor, { offsetsMin: [1440, 120] });
    const context = { ...actorOf(salon), linkSecret };
    const customer = { name: 'Freja', email: null, phone: null };
    const { id, customerId } = await bookManually(db, context, manual(salon, customer));
    expect(await emailsOf(salon, id)).toEqual([]);
    for (const email of ['a@bookly.test', null, 'b@bookly.test']) {
      await updateCustomer(db, actorOf(salon), customerId, { ...customer, email });
    }
    expect((await emailsOf(salon, id)).map(({ type, sendAt }) => [type, sendAt])).toEqual([
      ['reminder', minutesLater(at('10:00'), -1440)],
      ['reminder', minutesLater(at('10:00'), -120)],
    ]);
  });
});

describe('export', () => {
  it('has everything about them, but nobody of the team by ID', async () => {
    const { salon, appointment, id } = await withFreja();
    await setCustomerNotes(db, actorOf(salon), id, 'Likes tea');
    await moveManually(db, actorOf(salon), appointment.id, {
      ...{ staffId: salon.staffId, date: DAY, startMin: 660, isOutsideAccepted: false },
    });
    await salon.book({ startsAt: at('09:00').toISOString() });
    const data = await exportCustomer(db, actorOf(salon), id);
    expect(data).toMatchObject({
      ...{ business: { name: 'Salon' }, customer: { ...freja, notes: 'Likes tea' } },
      appointments: [
        {
          ...{ status: 'confirmed', bookedVia: 'page', startsAt: at('11:00').toISOString() },
          history: [
            { what: 'created', by: 'customer' },
            {
              ...{ what: 'rescheduled', by: 'business' },
              ...{ movedFrom: at('09:00').toISOString(), movedTo: at('11:00').toISOString() },
            },
          ],
        },
      ],
    });
    expect(data.appointments).toHaveLength(1);
    expect(data.appointments[0]?.emails.map(({ status }) => status)).toContain('planned');
    expect(JSON.stringify(data)).not.toContain(salon.actor.userId);
  });
});

describe('erasing', () => {
  it('waits for upcoming appointments and the email about a cancellation', async () => {
    const { salon, appointment, id } = await withFreja();
    const erase = (when = now) => eraseCustomer(db, actorOf(salon, when), id);
    await expect(erase()).rejects.toMatchObject(code('CUSTOMER_HAS_APPOINTMENTS'));
    await cancel(salon, appointment.id);
    await expect(erase()).rejects.toMatchObject(code('CUSTOMER_EMAIL_PENDING'));
    expect(await getCustomer(db, actorOf(salon), id)).toMatchObject(freja);
    // A worker that is down does not stop it forever.
    await erase(minutesLater(now, 5));
    const emails = await emailsOf(salon, appointment.id);
    expect(emails.filter(({ status }) => status === 'pending')).toEqual([]);
  });

  it('waits for a hold that runs, not for one that ran out', async () => {
    const salon = await newSalon();
    const { customerId } = await salon.book({ customer: freja }, { status: 'held' });
    const erase = (when: Date) => eraseCustomer(db, actorOf(salon, when), customerId);
    await expect(erase(now)).rejects.toMatchObject(code('CUSTOMER_HAS_APPOINTMENTS'));
    await erase(minutesLater(now, 11));
  });

  it('leaves the appointments, but nothing that says who it was', async () => {
    const { salon, appointment, id } = await withFreja();
    await setCustomerNotes(db, actorOf(salon), id, 'Likes tea');
    await exportCustomer(db, actorOf(salon), id);
    const token = manageToken(linkSecret, appointment.id);
    expect(await getManagedAppointment(db, token, later)).toMatchObject({ service: 'Haircut' });
    await eraseCustomer(db, actorOf(salon, later), id);
    // Safe to repeat.
    await eraseCustomer(db, actorOf(salon, later), id);

    const text = await everything(salon);
    for (const known of ['Freja', 'freja@', '20 30', 'tea']) expect(text).not.toContain(known);
    expect(await salon.find(appointment.id)).toMatchObject({
      ...{ status: 'confirmed', priceMinor: 8500, startsAt: at('09:00') },
    });
    expect(await salon.customers()).toMatchObject([{ id, name: ERASED_CUSTOMER_NAME }]);
    await expect(getManagedAppointment(db, token, later)).rejects.toMatchObject(
      code('APPOINTMENT_NOT_FOUND'),
    );

    const missing = code('CUSTOMER_NOT_FOUND');
    await expect(getCustomer(db, actorOf(salon), id)).rejects.toMatchObject(missing);
    await expect(updateCustomer(db, actorOf(salon), id, freja)).rejects.toMatchObject(missing);
    await expect(exportCustomer(db, actorOf(salon), id)).rejects.toMatchObject(missing);
    const context = { ...actorOf(salon), linkSecret };
    await expect(bookManually(db, context, manual(salon, { id }))).rejects.toMatchObject(missing);
    expect(await searchCustomers(db, salon.actor, 'erased')).toEqual([]);
    expect((await listCustomers(db, actorOf(salon), { query: '', offset: 0 })).customers).toEqual(
      [],
    );
  });

  it('makes someone who comes back a new customer', async () => {
    const { salon, id } = await withFreja();
    await eraseCustomer(db, actorOf(salon, later), id);
    const again = await salon.book({ customer: freja, startsAt: at('10:00').toISOString() });
    expect(again.customerId).not.toBe(id);
  });

  it('is kept by the database, also against our own mistakes', async () => {
    const { salon, id } = await withFreja();
    await eraseCustomer(db, actorOf(salon, later), id);
    for (const data of [{ name: 'Freja' }, { email: 'a@bookly.test' }, { notes: 'Tea' }]) {
      await expect(
        db.withTenant(salon.tenantId, (tx) => tx.customer.update({ where: { id }, data })),
      ).rejects.toThrow();
    }
  });

  it('never leaves a new booking with someone who was just erased', async () => {
    for (let round = 0; round < 8; round++) {
      const salon = await newSalon();
      const first = await salon.book({ customer: freja });
      const { customerId: id } = first;
      await cancel(salon, first.id);
      await sendAll(salon);
      const [erased, byEmail, byId] = await Promise.allSettled([
        eraseCustomer(db, actorOf(salon), id),
        createAppointment(db, salon.context, salon.request({ customer: freja })),
        bookManually(db, { ...actorOf(salon), linkSecret }, manual(salon, { id })),
      ]);
      const customer = (await salon.customers()).find((row) => row.id === id);
      const upcoming = (await salon.all()).filter(
        (row) => row.customerId === id && row.status === 'confirmed',
      );
      expect(byEmail.status).toBe('fulfilled');
      if (erased.status === 'fulfilled') {
        expect(customer?.name).toBe(ERASED_CUSTOMER_NAME);
        expect(upcoming).toEqual([]);
        expect(byId).toMatchObject({ reason: code('CUSTOMER_NOT_FOUND') });
      } else {
        expect(erased.reason).toMatchObject(code('CUSTOMER_HAS_APPOINTMENTS'));
        expect(customer).toMatchObject(freja);
      }
    }
  });
});
