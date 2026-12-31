import { isUniqueViolation, type Database, type TenantTx, type Payment } from '@bookly/db';
import {
  dateIn,
  type CalendarStatus,
  type CustomerAppointment,
  type CustomerListInput,
  type CustomerListResponse,
  type CustomerResponse,
  type UpdateCustomerInput,
} from '@bookly/shared';
import { matchCustomers } from './customer-search.js';
import { DomainError } from './errors.js';
import { paidMinorOf } from './paid.js';
import { lockCustomer, shareBusiness } from './lock.js';
import type { Actor } from './members.js';
import { planReminders } from './notifications.js';

// For owners and admins. They come from bookings, so nobody adds them here.

export interface CustomerActor extends Actor {
  now: Date;
}

const PAGE_SIZE = 50;
const MAX_PAST = 100;

export async function listCustomers(
  db: Database,
  { tenantId, now }: CustomerActor,
  { query, offset }: CustomerListInput,
): Promise<CustomerListResponse> {
  return db.withTenant(tenantId, async (tx) => {
    const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const found = await matchCustomers(tx, {
      ...{ tenantId, query, offset, viewer: { isManager: true, own: undefined } },
      // One more says whether there are more.
      limit: PAGE_SIZE + 1,
    });
    const shown = found.slice(0, PAGE_SIZE);
    const of = { tenantId, customerId: { in: shown.map(({ id }) => id) } };
    const [next, last, noShows] = [
      await tx.appointment.groupBy({
        by: ['customerId'],
        where: { ...of, status: 'confirmed', endsAt: { gt: now } },
        _min: { startsAt: true },
      }),
      await tx.appointment.groupBy({
        by: ['customerId'],
        // The worker needs a moment to complete what is over.
        where: { ...of, status: { in: ['confirmed', 'completed'] }, endsAt: { lte: now } },
        _max: { startsAt: true },
      }),
      await tx.appointment.groupBy({
        by: ['customerId'],
        where: { ...of, status: 'no_show' },
        _count: true,
      }),
    ];
    const nextOf = new Map(next.map((row) => [row.customerId, row._min.startsAt]));
    const lastOf = new Map(last.map((row) => [row.customerId, row._max.startsAt]));
    const noShowsOf = new Map(noShows.map((row) => [row.customerId, row._count]));
    return {
      ...{ timezone, today: dateIn(timezone, now), hasMore: found.length > PAGE_SIZE },
      customers: shown.map((customer) => ({
        ...customer,
        nextAt: nextOf.get(customer.id)?.toISOString() ?? null,
        lastAt: lastOf.get(customer.id)?.toISOString() ?? null,
        noShows: noShowsOf.get(customer.id) ?? 0,
      })),
    };
  });
}

/** What is still to come: a hold that runs, or an appointment that is not over. */
export const isUpcoming = (now: Date) => ({
  OR: [
    { status: 'held' as const, holdExpiresAt: { gt: now } },
    { status: 'confirmed' as const, endsAt: { gt: now } },
  ],
});

export async function getCustomer(
  db: Database,
  { tenantId, now }: CustomerActor,
  id: string,
): Promise<CustomerResponse> {
  return db.withTenant(tenantId, async (tx) => {
    const { name, email, phone, notes, createdAt } = await findSaved(tx, tenantId, id);
    const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const of = { tenantId, customerId: id };
    const onlyName = { select: { name: true } };
    const include = { service: onlyName, staff: onlyName, payment: true };
    const upcoming = await tx.appointment.findMany({
      where: { ...of, ...isUpcoming(now) },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      include,
    });
    const past = await tx.appointment.findMany({
      where: {
        ...of,
        OR: [
          { status: { in: ['completed', 'cancelled', 'no_show'] } },
          { status: 'confirmed', endsAt: { lte: now } },
        ],
      },
      orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
      take: MAX_PAST + 1,
      include,
    });
    const count = (status: CalendarStatus[]) =>
      tx.appointment.count({ where: { ...of, status: { in: status } } });
    return {
      ...{ id, name, email, phone, notes, createdAt: createdAt.toISOString() },
      ...{ timezone, today: dateIn(timezone, now) },
      counts: {
        appointments: await count(['confirmed', 'completed', 'cancelled', 'no_show']),
        cancelled: await count(['cancelled']),
        noShows: await count(['no_show']),
      },
      upcoming: upcoming.map(toAppointment),
      past: past.slice(0, MAX_PAST).map(toAppointment),
      hasMorePast: past.length > MAX_PAST,
    };
  });
}

interface Row {
  id: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  staffId: string;
  priceMinor: number;
  payment: Payment | null;
  currency: string;
  service: { name: string };
  staff: { name: string };
}

const toAppointment = (row: Row): CustomerAppointment => ({
  ...{ id: row.id, status: row.status as CalendarStatus, staffId: row.staffId },
  ...{ startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() },
  ...{ service: row.service.name, staff: row.staff.name },
  ...{ priceMinor: row.priceMinor, currency: row.currency, paidMinor: paidMinorOf(row.payment) },
});

/** Someone who was erased does not exist any more. */
export async function findSaved(tx: TenantTx, tenantId: string, id: string) {
  const customer = await tx.customer.findFirst({ where: { tenantId, id, erasedAt: null } });
  if (!customer) throw new DomainError('CUSTOMER_NOT_FOUND', 'This customer does not exist.');
  return customer;
}

/** Emails from now on go to the new address, also about existing appointments. */
export async function updateCustomer(
  db: Database,
  actor: CustomerActor,
  id: string,
  input: UpdateCustomerInput,
): Promise<void> {
  const { tenantId, now } = actor;
  try {
    await db.withTenant(tenantId, async (tx) => {
      const before = await lockSaved(tx, tenantId, id);
      const names = ['name', 'email', 'phone'] as const;
      const changed = names.filter((name) => input[name] !== before[name]);
      if (changed.length === 0) return;
      const { name, email, phone } = input;
      await tx.customer.update({ where: { id }, data: { name, email, phone } });
      if (email && !before.email) await planReminders(tx, { tenantId, customerId: id }, now);
      await auditCustomer(tx, actor, 'changed', id, { fields: changed });
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    throw new DomainError('CUSTOMER_EMAIL_TAKEN', 'Another customer has this email address.');
  }
}

export async function setCustomerNotes(
  db: Database,
  actor: CustomerActor,
  id: string,
  notes: string | null,
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    const before = await lockSaved(tx, tenantId, id);
    if (before.notes === notes) return;
    await tx.customer.update({ where: { id }, data: { notes } });
    await auditCustomer(tx, actor, 'changed', id, { fields: ['notes'] });
  });
}

/** The business first, as in every booking, so that two changes cannot wait for each other. */
async function lockSaved(tx: TenantTx, tenantId: string, id: string) {
  await shareBusiness(tx, tenantId);
  await lockCustomer(tx, id);
  return findSaved(tx, tenantId, id);
}

/** Which fields changed, never what is in them: entries stay after someone is erased. */
export async function auditCustomer(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  what: 'changed' | 'exported' | 'erased',
  id: string,
  data: { fields?: string[] } = {},
): Promise<void> {
  await tx.auditLogEntry.create({
    data: {
      ...{ tenantId, actor: `user:${userId}`, action: `customer.${what}` },
      ...{ target: `customer:${id}`, data },
    },
  });
}
