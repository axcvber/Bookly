import { randomUUID } from 'node:crypto';
import { isOverlapViolation, type Appointment, type Database, type TenantTx } from '@bookly/db';
import type { ServiceLength, timesOf } from '@bookly/scheduling';
import { policySnapshotSchema } from '@bookly/shared';
import { changeStatus, readLocked, type AppointmentActor } from './appointment-states.js';
import type { BookingBusiness } from './availability.js';
import { DomainError } from './errors.js';
import { hashToken, manageToken } from './link-token.js';
import { planBooked } from './notifications.js';

// What online and manual bookings have in common. Only for this package.

const MINUTE = 60_000;
export const HOLD_MINUTES = 10;

interface NewAppointment {
  tenantId: string;
  now: Date;
  source: 'page' | 'assistant' | 'dashboard';
  status: 'held' | 'confirmed';
  actor: AppointmentActor;
  /** BOOKING_LINK_SECRET */
  linkSecret: string;
  idempotencyKey: string;
  business: BookingBusiness;
  service: { id: string; priceMinor: number };
  /** What has to be paid online. Only for customers. */
  dueMinor?: number;
  staffId: string;
  customerId: string;
  times: ReturnType<typeof timesOf>;
  /** For the event. Never names or contact details. */
  asked: Record<string, string | null>;
}

/** Copies the price and the policy, so that later changes do not affect it. */
export async function insertAppointment(
  tx: TenantTx,
  { tenantId, now, source, status, actor, linkSecret, idempotencyKey, ...what }: NewAppointment,
): Promise<Appointment> {
  const { business, service, staffId, customerId, times, asked, dueMinor = 0 } = what;
  const id = randomUUID();
  const appointment = await tx.appointment.create({
    data: {
      ...{ id, tenantId, staffId, serviceId: service.id, customerId, status, source, ...times },
      holdExpiresAt: status === 'held' ? new Date(now.getTime() + HOLD_MINUTES * MINUTE) : null,
      ...{ priceMinor: service.priceMinor, depositMinor: dueMinor, currency: business.currency },
      policySnapshot: policySnapshotSchema.parse(business),
      ...{ manageTokenHash: hashToken(manageToken(linkSecret, id)), idempotencyKey },
    },
  });
  await tx.appointmentEvent.create({
    data: { tenantId, appointmentId: id, type: 'created', actor, data: asked },
  });
  if (status === 'confirmed') await planBooked(tx, appointment, { actor, now });
  return appointment;
}

/**
 * What the business has saved stays: nobody has checked that this email belongs to
 * the person who books. Only a phone number that is missing is added.
 */
export async function findOrCreateCustomer(
  tx: TenantTx,
  tenantId: string,
  { name, email, phone }: { name: string; email: string | null; phone: string | null },
): Promise<string> {
  if (!email) return (await tx.customer.create({ data: { tenantId, name, phone } })).id;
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

/** The constraint does not know the time, so holds that ran out still block it. */
export async function expireStaleHolds(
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

/** Does nothing when it is not due, for example because it was paid just now. */
export async function settle(tx: TenantTx, id: string, now: Date): Promise<void> {
  const { status, holdExpiresAt, endsAt } = await readLocked(tx, id);
  if (status === 'held' && holdExpiresAt && holdExpiresAt <= now) {
    await changeStatus(tx, id, 'expired', { actor: 'system', now });
  } else if (status === 'confirmed' && endsAt <= now) {
    await changeStatus(tx, id, 'completed', { actor: 'system', now });
  }
}

/** As it was booked, even if the service is different by now. */
export function lengthOf({ startsAt, endsAt, blockedFrom, blockedTo }: Appointment): ServiceLength {
  const minutes = (from: Date, to: Date) => (to.getTime() - from.getTime()) / MINUTE;
  return {
    durationMin: minutes(startsAt, endsAt),
    bufferBeforeMin: minutes(blockedFrom, startsAt),
    bufferAfterMin: minutes(endsAt, blockedTo),
  };
}

export const slotTaken = () => new DomainError('SLOT_TAKEN', 'This time is no longer free.');

/** Whatever the checks missed, the constraint has the last word. */
export async function refusingOverlaps<T>(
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
