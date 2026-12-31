import type { Appointment, Database, Payment } from '@bookly/db';
import { policySnapshotSchema, type PaymentResponse } from '@bookly/shared';
import { changeStatus, readLocked } from './appointment-states.js';
import { confirmAppointment } from './appointments.js';
import { findBusinessBySlug } from './booking-page.js';
import { DomainError } from './errors.js';

// What customers pay online for an appointment. As with the accounts, whoever calls these
// functions talks to Stripe, before or after them, never in a transaction.

export type PaymentToStart = Pick<
  Payment,
  'id' | 'tenantId' | 'stripeAccountId' | 'amountMinor' | 'currency'
>;

/** What Stripe calls the payment. Safe to repeat. */
export async function savePaymentIntent(
  db: Database,
  { id, tenantId }: Pick<Payment, 'id' | 'tenantId'>,
  stripePaymentIntentId: string,
): Promise<void> {
  await db.withTenant(tenantId, (tx) =>
    tx.payment.updateMany({
      where: { id, tenantId, stripePaymentIntentId: null },
      data: { stripePaymentIntentId },
    }),
  );
}

export interface PaymentPage {
  /** What we know. Stripe may already know more. */
  state: Exclude<PaymentResponse['state'], 'confirming'>;
  page: Omit<PaymentResponse, 'state' | 'staff' | 'stripe'> & {
    staff: { name: string; photoKey: string | null };
  };
  stripeAccountId: string;
  /** Null until Stripe has answered, and then nobody could pay. */
  stripePaymentIntentId: string | null;
}

export async function getPaymentPage(
  db: Database,
  slug: string,
  id: string,
  now: Date,
): Promise<PaymentPage> {
  const tenantId = await findBusinessBySlug(db, slug);
  const found = await db.withTenant(tenantId, (tx) =>
    tx.payment.findUnique({
      where: { id },
      include: {
        appointment: {
          include: {
            service: { select: { name: true } },
            staff: { select: { name: true, photoKey: true } },
          },
        },
      },
    }),
  );
  if (!found) throw notFound();
  const { appointment, amountMinor, currency, stripeAccountId, stripePaymentIntentId } = found;
  const { service, staff, startsAt, endsAt, priceMinor, holdExpiresAt } = appointment;
  const left = appointment.status === 'held' && holdExpiresAt ? +holdExpiresAt - +now : 0;
  return {
    state: stateOf(found, appointment, now),
    page: {
      ...{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      ...{ service: service.name, staff, priceMinor, dueMinor: amountMinor, currency },
      policies: policySnapshotSchema.parse(appointment.policySnapshot),
      expiresInSec: Math.max(0, Math.floor(left / 1000)),
    },
    ...{ stripeAccountId, stripePaymentIntentId },
  };
}

function stateOf(
  payment: Payment,
  { status, holdExpiresAt }: Appointment,
  now: Date,
): PaymentPage['state'] {
  const isOver =
    status === 'expired' || (status === 'held' && holdExpiresAt && holdExpiresAt <= now);
  if (isOver) return payment.status === 'paid' ? 'not_booked' : 'expired';
  if (status === 'held') return 'open';
  return status === 'confirmed' ? 'booked' : 'closed';
}

/**
 * Gives the time back before the hold is over. Does nothing once it is paid. Safe to repeat.
 */
export async function releaseHold(
  db: Database,
  { tenantId, now }: { tenantId: string; now: Date },
  paymentId: string,
  actor: 'customer' | 'system',
): Promise<void> {
  await db.withTenant(tenantId, async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw notFound();
    const { status } = await readLocked(tx, payment.appointmentId);
    const current = await tx.payment.findUnique({ where: { id: paymentId } });
    if (status !== 'held' || current?.status !== 'open') return;
    await changeStatus(tx, payment.appointmentId, 'expired', { actor, now });
  });
}

export async function releaseHoldOnPage(
  db: Database,
  slug: string,
  paymentId: string,
  now: Date,
): Promise<void> {
  const tenantId = await findBusinessBySlug(db, slug);
  await releaseHold(db, { tenantId, now }, paymentId, 'customer');
}

/** What Stripe says about a payment that succeeded. */
export interface ReceivedPayment {
  stripePaymentIntentId: string;
  stripeAccountId: string;
  receivedMinor: number;
  currency: string;
}

export type PaymentOutcome =
  /** Now, or by an earlier event */
  | 'confirmed'
  /** The money is there, but the appointment cannot be. */
  | 'not_booked'
  /** We never asked for this payment, for example because another Bookly did. */
  | 'unknown'
  /** It is ours, but not what we asked for. */
  | 'different';

/**
 * Confirms the appointment. Only for what Stripe itself has said, after a verified webhook:
 * the IDs come from there and can be made up by a business, so everything has to match what
 * we saved. Safe to repeat.
 */
export async function receivePayment(
  db: Database,
  { tenantId, paymentId, now }: { tenantId: string; paymentId: string; now: Date },
  received: ReceivedPayment,
): Promise<PaymentOutcome> {
  const { stripePaymentIntentId, stripeAccountId, receivedMinor, currency } = received;
  const payment = await db.withTenant(tenantId, (tx) =>
    tx.payment.findUnique({ where: { id: paymentId } }),
  );
  if (!payment) return 'unknown';
  const isSame =
    payment.stripePaymentIntentId === stripePaymentIntentId &&
    payment.stripeAccountId === stripeAccountId &&
    payment.amountMinor === receivedMinor &&
    payment.currency === currency;
  if (!isSame) return 'different';

  const { appointmentId } = payment;
  const outcome = await confirmOnce(db, { tenantId, now }, appointmentId);
  // Last, so that nobody reads "paid, but not booked" while it is being booked. After a crash
  // in between, the event comes again.
  await db.withTenant(tenantId, (tx) =>
    tx.payment.updateMany({
      where: { id: paymentId, tenantId, status: 'open' },
      data: { status: 'paid', paidAt: now },
    }),
  );
  return outcome;
}

async function confirmOnce(
  db: Database,
  { tenantId, now }: { tenantId: string; now: Date },
  appointmentId: string,
): Promise<'confirmed' | 'not_booked'> {
  const confirmations = await db.withTenant(tenantId, (tx) =>
    tx.appointmentEvent.count({ where: { tenantId, appointmentId, type: 'confirmed' } }),
  );
  // By now it may be over or cancelled, which an old event must not change.
  if (confirmations > 0) return 'confirmed';
  try {
    await confirmAppointment(db, { tenantId, now }, appointmentId);
    return 'confirmed';
  } catch (error) {
    const isLost =
      error instanceof DomainError &&
      (error.code === 'SLOT_TAKEN' || error.code === 'APPOINTMENT_NOT_CHANGEABLE');
    if (isLost) return 'not_booked';
    throw error;
  }
}

const notFound = () => new DomainError('PAYMENT_NOT_FOUND', 'This payment does not exist.');
