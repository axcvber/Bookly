import type { Database } from '@bookly/db';
import { ERASED_CUSTOMER_NAME, type CustomerExport } from '@bookly/shared';
import { auditCustomer, findSaved, isUpcoming, type CustomerActor } from './customers.js';
import { DomainError } from './errors.js';
import { paidMinorOf } from './paid.js';
import { lockBusiness, lockCustomer } from './lock.js';

// What people can ask a business for: a copy of their data, and to be forgotten.

/** How long erasing waits for the email about a cancellation. */
const EMAIL_WAIT_MS = 5 * 60_000;

/** Everything about one customer, but never who of the team did what. */
export async function exportCustomer(
  db: Database,
  actor: CustomerActor,
  id: string,
): Promise<CustomerExport> {
  const { tenantId, now } = actor;
  return db.withTenant(tenantId, async (tx) => {
    const { name, email, phone, notes, createdAt } = await findSaved(tx, tenantId, id);
    const business = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const appointments = await tx.appointment.findMany({
      where: { tenantId, customerId: id },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      include: {
        ...{ service: true, staff: true, payment: true },
        events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
        // The others are for the team.
        notifications: { where: { membershipId: null }, orderBy: [{ sendAt: 'asc' }] },
      },
    });
    await auditCustomer(tx, actor, 'exported', id);
    return {
      exportedAt: now.toISOString(),
      business: { name: business.name, timezone: business.timezone },
      customer: { name, email, phone, notes, createdAt: createdAt.toISOString() },
      appointments: appointments.map(
        ({ service, staff, payment, events, notifications, ...row }) => ({
          ...{ status: row.status, service: service.name, staff: staff.name },
          ...{ startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() },
          paidMinor: paidMinorOf(payment),
          ...{ priceMinor: row.priceMinor, currency: row.currency, bookedVia: row.source },
          history: events.map((event) => ({
            ...{ at: event.createdAt.toISOString(), what: event.type, by: roleOf(event.actor) },
            ...(event.type === 'rescheduled' && movedBetween(event.data)),
          })),
          emails: notifications.map(({ type, status, sentAt, sendAt }) => {
            if (status === 'sent') return { type, status, at: sentAt?.toISOString() ?? null };
            const isPlanned = status === 'pending' || status === 'sending';
            return isPlanned
              ? { type, status: 'planned', at: sendAt.toISOString() }
              : { type, status: 'not_sent', at: null };
          }),
        }),
      ),
    };
  });
}

const roleOf = (actor: string) =>
  actor === 'customer' ? 'customer' : actor.startsWith('user:') ? 'business' : 'system';

function movedBetween(data: unknown) {
  const { from, to } = data as { from: { startsAt: string }; to: { startsAt: string } };
  return { movedFrom: from.startsAt, movedTo: to.startsAt };
}

/**
 * Forgets who it was. The appointments stay, for the calendar and the numbers of the
 * business, and their links stop working. Cannot be undone. Safe to repeat.
 */
export async function eraseCustomer(db: Database, actor: CustomerActor, id: string): Promise<void> {
  const { tenantId, now } = actor;
  await db.withTenant(tenantId, async (tx) => {
    // Nobody can book or move anything until this is done.
    await lockBusiness(tx, tenantId);
    const known = await tx.customer.findFirst({ where: { tenantId, id } });
    if (known?.erasedAt) return;
    await findSaved(tx, tenantId, id);

    const of = { tenantId, customerId: id };
    const upcoming = await tx.appointment.count({ where: { ...of, ...isUpcoming(now) } });
    if (upcoming > 0) {
      throw new DomainError(
        'CUSTOMER_HAS_APPOINTMENTS',
        'This customer has upcoming appointments. Cancel them first.',
      );
    }
    const emails = { tenantId, membershipId: null, appointment: of };
    const onItsWay = await tx.notification.count({
      where: {
        ...{ ...emails, type: 'cancelled', status: 'pending', attempts: 0 },
        sendAt: { gt: new Date(now.getTime() - EMAIL_WAIT_MS), lte: now },
      },
    });
    if (onItsWay > 0) {
      throw new DomainError(
        'CUSTOMER_EMAIL_PENDING',
        'The email about the cancellation is on its way. Try again in a few minutes.',
      );
    }

    await tx.appointment.updateMany({ where: of, data: { manageTokenHash: null } });
    await tx.notification.updateMany({
      where: { ...emails, status: { in: ['pending', 'failed'] } },
      data: { status: 'cancelled' },
    });
    await lockCustomer(tx, id);
    await tx.customer.update({
      where: { id },
      data: {
        ...{ name: ERASED_CUSTOMER_NAME, email: null, phone: null, notes: null },
        erasedAt: now,
      },
    });
    await auditCustomer(tx, actor, 'erased', id);
  });
}
