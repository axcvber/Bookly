import { randomUUID } from 'node:crypto';
import {
  isOverlapViolation,
  isUniqueViolation,
  type Appointment,
  type Database,
  type TenantTx,
} from '@bookly/db';
import { timesOf, type ServiceLength } from '@bookly/scheduling';
import { dateIn, policySnapshotSchema, type BookingInput } from '@bookly/shared';
import {
  changeStatus,
  notChangeable,
  readLocked,
  type AppointmentActor,
} from './appointment-states.js';
import {
  findBookableService,
  findBusiness,
  findCandidates,
  findFree,
  findLeastBusy,
  type BookingBusiness,
} from './availability.js';
import { DomainError } from './errors.js';
import { lockCustomer, lockStaff, shareBusiness } from './lock.js';
import { hashManageToken, manageToken } from './manage-token.js';
import { onlineBookingOff } from './publishing.js';

const MINUTE = 60_000;
export const HOLD_MINUTES = 10;
/** For one customer of a business, so that nobody can fill its calendar. */
export const MAX_HOLDS = 2;
export const MAX_UPCOMING = 10;

export interface BookingContext {
  tenantId: string;
  now: Date;
  source: 'page' | 'assistant';
  /** Held when it still has to be paid. Decided by the server, never by the request. */
  status: 'held' | 'confirmed';
  /** BOOKING_LINK_SECRET, for the link with which the customer manages it. */
  linkSecret: string;
}

/**
 * Books a time that is still free, or throws SLOT_TAKEN. Sending the same request
 * again returns the same appointment, in the state it has by then.
 */
export async function createAppointment(
  db: Database,
  context: BookingContext,
  input: BookingInput,
): Promise<Appointment> {
  const run = () => refusingOverlaps(db, context.tenantId, (tx) => book(tx, context, input));
  try {
    return await run();
  } catch (error) {
    // The same key at the same moment, for another time. Now the first one is there.
    if (!isUniqueViolation(error)) throw error;
    return run();
  }
}

async function book(
  tx: TenantTx,
  { tenantId, now, source, status, linkSecret }: BookingContext,
  input: BookingInput,
): Promise<Appointment> {
  await shareBusiness(tx, tenantId);
  const repeated = await findRepeated(tx, tenantId, input);
  if (repeated) return repeated;

  const startsAt = new Date(input.startsAt);
  const { serviceId, staffId, idempotencyKey } = input;
  const business = await findBusiness(tx, tenantId);
  if (!business.publishedAt) throw onlineBookingOff();
  const service = await findBookableService(tx, serviceId);
  if (input.price.minor !== service.priceMinor || input.price.currency !== business.currency) {
    throw new DomainError('PRICE_CHANGED', 'The price has changed. Check it and book again.');
  }
  const candidates = await findCandidates(tx, { tenantId, serviceId, staffId });
  const query = { service, startsAt, now };

  // Without locks first, so that late requests for a popular time do not queue up.
  let free = await findFreeAt(tx, business, { ...query, staffIds: candidates });
  if (free.length > 0) {
    await lockStaff(tx, free);
    free = await findFreeAt(tx, business, { ...query, staffIds: free });
  }
  // Perhaps this same request took it, a moment ago.
  const first = await findRepeated(tx, tenantId, input);
  if (first) return first;
  const chosen = await findLeastBusy(tx, business, { staffIds: free, startsAt, now });
  if (!chosen) throw slotTaken();

  const times = timesOf(startsAt, service);
  await expireStaleHolds(tx, { tenantId, staffId: chosen, ...times, now });
  const customerId = await findOrCreateCustomer(tx, tenantId, input.customer);
  await assertNotTooMany(tx, { tenantId, customerId, now });
  const id = randomUUID();
  const appointment = await tx.appointment.create({
    data: {
      ...{ id, tenantId, staffId: chosen, serviceId, customerId, status, source, ...times },
      holdExpiresAt: status === 'held' ? new Date(now.getTime() + HOLD_MINUTES * MINUTE) : null,
      ...{ priceMinor: service.priceMinor, currency: business.currency },
      policySnapshot: policySnapshotSchema.parse(business),
      ...{ manageTokenHash: hashManageToken(manageToken(linkSecret, id)), idempotencyKey },
    },
  });
  await tx.appointmentEvent.create({
    data: {
      ...{ tenantId, appointmentId: id, type: 'created', actor: 'customer' },
      // What was asked for, to recognise the same request.
      data: { status, serviceId, staffId, startsAt: startsAt.toISOString() },
    },
  });
  return appointment;
}

/** The appointment that an earlier request with this key created. */
async function findRepeated(
  tx: TenantTx,
  tenantId: string,
  { idempotencyKey, serviceId, staffId, startsAt, customer }: BookingInput,
): Promise<Appointment | null> {
  const found = await tx.appointment.findUnique({
    where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
    include: { customer: true, events: { where: { type: 'created' } } },
  });
  if (!found) return null;
  const { customer: saved, events, ...appointment } = found;
  const asked = events[0]?.data as Record<string, unknown> | undefined;
  const isSame =
    saved.email === customer.email &&
    asked?.['serviceId'] === serviceId &&
    asked['staffId'] === staffId &&
    asked['startsAt'] === new Date(startsAt).toISOString();
  if (isSame) return appointment;
  throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This key was used for another booking.');
}

/**
 * What the business has saved stays: nobody has checked that this email belongs to
 * the person who books. Only a phone number that is missing is added.
 */
async function findOrCreateCustomer(
  tx: TenantTx,
  tenantId: string,
  { name, email, phone }: BookingInput['customer'],
): Promise<string> {
  // In one statement, so that two first bookings at once create one customer.
  const customer = await tx.customer.upsert({
    where: { tenantId_email: { tenantId, email } },
    create: { tenantId, name, email, phone },
    update: {},
  });
  if (phone && !customer.phone) {
    await tx.customer.updateMany({ where: { id: customer.id, phone: null }, data: { phone } });
  }
  return customer.id;
}

/** What the business booked by hand does not count. */
async function assertNotTooMany(
  tx: TenantTx,
  { tenantId, customerId, now }: { tenantId: string; customerId: string; now: Date },
): Promise<void> {
  await lockCustomer(tx, customerId);
  const own = { tenantId, customerId, source: { not: 'dashboard' as const } };
  const holds = await tx.appointment.count({
    where: { ...own, status: 'held', holdExpiresAt: { gt: now } },
  });
  const upcoming = await tx.appointment.count({
    where: { ...own, status: 'confirmed', endsAt: { gt: now } },
  });
  if (holds >= MAX_HOLDS || holds + upcoming >= MAX_UPCOMING) {
    throw new DomainError('TOO_MANY_BOOKINGS', 'This customer has too many open bookings.');
  }
}

interface FreeAtQuery {
  staffIds: string[];
  service: ServiceLength;
  startsAt: Date;
  now: Date;
  except?: string;
}

/** Which of these people can take a booking at exactly this time. */
async function findFreeAt(
  tx: TenantTx,
  business: BookingBusiness,
  { startsAt, ...query }: FreeAtQuery,
): Promise<string[]> {
  const date = dateIn(business.timezone, startsAt);
  const staff = await findFree(tx, business, { ...query, from: date, to: date });
  return staff
    .filter(({ slots }) => slots.some((slot) => slot.startsAt.getTime() === startsAt.getTime()))
    .map(({ staffId }) => staffId);
}

/** The constraint does not know the time, so holds that ran out still block it. */
async function expireStaleHolds(
  tx: TenantTx,
  range: { tenantId: string; staffId: string; blockedFrom: Date; blockedTo: Date; now: Date },
): Promise<void> {
  const { tenantId, staffId, blockedFrom, blockedTo, now } = range;
  const stale = await tx.appointment.findMany({
    where: {
      ...{ tenantId, staffId, status: 'held', holdExpiresAt: { lte: now } },
      ...{ blockedFrom: { lt: blockedTo }, blockedTo: { gt: blockedFrom } },
    },
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  for (const { id } of stale) await settle(tx, id, now);
}

/** After a payment. Also brings back a hold that ran out, if its time is still free. */
export async function confirmAppointment(
  db: Database,
  { tenantId, now }: { tenantId: string; now: Date },
  id: string,
): Promise<Appointment> {
  return refusingOverlaps(db, tenantId, async (tx) => {
    await shareBusiness(tx, tenantId);
    const found = await tx.appointment.findUnique({ where: { id } });
    if (found) await lockStaff(tx, [found.staffId]);
    const before = await readLocked(tx, id);
    if (before.status === 'expired') await expireStaleHolds(tx, { ...before, now });
    return changeStatus(tx, id, 'confirmed', { actor: 'system' });
  });
}

export interface ChangeContext {
  tenantId: string;
  actor: AppointmentActor;
  now: Date;
}

/**
 * Customers can cancel until it starts, but not always for free. When the business
 * cancels, it is always free for the customer.
 */
export async function cancelAppointment(
  db: Database,
  { tenantId, actor, now }: ChangeContext,
  id: string,
): Promise<{ appointment: Appointment; isFree: boolean }> {
  return db.withTenant(tenantId, async (tx) => {
    const before = await readLocked(tx, id);
    if (before.status === 'cancelled') {
      const event = await tx.appointmentEvent.findFirst({
        where: { tenantId, appointmentId: id, type: 'cancelled' },
      });
      const { isFree } = (event?.data ?? {}) as { isFree?: boolean };
      return { appointment: before, isFree: isFree === true };
    }
    if (actor === 'customer' && now >= before.startsAt) throw notChangeable();
    const isFree = actor !== 'customer' || isWithinFreeTime(before, now);
    const appointment = await changeStatus(tx, id, 'cancelled', { actor, data: { isFree } });
    return { appointment, isFree };
  });
}

/**
 * Moves it to a time that is still free, with the same length and price. If the time
 * is taken, it stays where it was. Safe to repeat.
 */
export async function rescheduleAppointment(
  db: Database,
  { tenantId, actor, now }: ChangeContext,
  id: string,
  { startsAt, staffId }: { startsAt: Date; /** Someone else, if given. */ staffId?: string },
): Promise<Appointment> {
  return refusingOverlaps(db, tenantId, async (tx) => {
    await shareBusiness(tx, tenantId);
    const found = await tx.appointment.findUnique({ where: { id } });
    const target = staffId ?? found?.staffId;
    if (target) await lockStaff(tx, [target]);
    const before = await readLocked(tx, id);
    const from = { staffId: before.staffId, startsAt: before.startsAt.toISOString() };
    // Someone moved it to another person before the locks.
    if (!staffId && target !== before.staffId) throw notChangeable();
    const to = { staffId: target ?? before.staffId, startsAt: startsAt.toISOString() };
    if (before.status !== 'confirmed') throw notChangeable();
    if (to.staffId === from.staffId && to.startsAt === from.startsAt) return before;
    if (actor === 'customer' && !customerCanMove(before, now)) throw notChangeable();

    const business = await findBusiness(tx, tenantId);
    const service = lengthOf(before);
    const candidates = await findCandidates(tx, { ...before, staffId: to.staffId });
    const query = { service, startsAt, now, except: id };
    const free = await findFreeAt(tx, business, { ...query, staffIds: candidates });
    if (free.length === 0) throw slotTaken();
    const times = timesOf(startsAt, service);
    await expireStaleHolds(tx, { tenantId, staffId: to.staffId, ...times, now });
    const appointment = await tx.appointment.update({
      where: { id },
      data: { staffId: to.staffId, ...times },
    });
    await tx.appointmentEvent.create({
      data: { tenantId, appointmentId: id, type: 'rescheduled', actor, data: { from, to } },
    });
    return appointment;
  });
}

/** Expires a hold that ran out, or completes an appointment that ended. For the worker. */
export async function settleAppointment(
  db: Database,
  { tenantId, now }: { tenantId: string; now: Date },
  id: string,
): Promise<void> {
  await db.withTenant(tenantId, (tx) => settle(tx, id, now));
}

/** Does nothing when it is not due, for example because it was paid just now. */
async function settle(tx: TenantTx, id: string, now: Date): Promise<void> {
  const { status, holdExpiresAt, endsAt } = await readLocked(tx, id);
  if (status === 'held' && holdExpiresAt && holdExpiresAt <= now) {
    await changeStatus(tx, id, 'expired', { actor: 'system' });
  } else if (status === 'confirmed' && endsAt <= now) {
    await changeStatus(tx, id, 'completed', { actor: 'system' });
  }
}

/** By the policy at the time of booking. The last moment still counts. */
export function freeUntil({ startsAt, policySnapshot }: Appointment): Date {
  const { freeCancellationMin } = policySnapshotSchema.parse(policySnapshot);
  return new Date(startsAt.getTime() - freeCancellationMin * MINUTE);
}

const isWithinFreeTime = (appointment: Appointment, now: Date) => now <= freeUntil(appointment);

/** Whether the customer can still do this, without the business. */
export const customerCanCancel = ({ status, startsAt }: Appointment, now: Date): boolean =>
  status === 'confirmed' && now < startsAt;

export const customerCanMove = (appointment: Appointment, now: Date): boolean =>
  appointment.status === 'confirmed' &&
  // Without a limit it is free until the start, and then it is over.
  now < appointment.startsAt &&
  policySnapshotSchema.parse(appointment.policySnapshot).customersCanReschedule &&
  isWithinFreeTime(appointment, now);

/** As it was booked, even if the service is different by now. */
export function lengthOf({ startsAt, endsAt, blockedFrom, blockedTo }: Appointment): ServiceLength {
  const minutes = (from: Date, to: Date) => (to.getTime() - from.getTime()) / MINUTE;
  return {
    durationMin: minutes(startsAt, endsAt),
    bufferBeforeMin: minutes(blockedFrom, startsAt),
    bufferAfterMin: minutes(endsAt, blockedTo),
  };
}

const slotTaken = () => new DomainError('SLOT_TAKEN', 'This time is no longer free.');

/** Whatever the checks missed, the constraint has the last word. */
async function refusingOverlaps<T>(
  db: Database,
  tenantId: string,
  fn: (tx: TenantTx) => Promise<T>,
): Promise<T> {
  try {
    return await db.withTenant(tenantId, fn);
  } catch (error) {
    if (isOverlapViolation(error)) throw slotTaken();
    throw error;
  }
}
