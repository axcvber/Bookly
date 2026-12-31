import type { Database, PaymentAccountStatus, Service, TenantTx } from '@bookly/db';
import {
  findSlots,
  mergeSlots,
  type ServiceLength,
  type SharedSlot,
  type Slot,
  type WorkingTime,
} from '@bookly/scheduling';
import { addDays, dateIn, type Policies } from '@bookly/shared';
import { fromDay, groupByDate, toDay } from './days.js';
import { DomainError } from './errors.js';

export interface AvailabilityQuery {
  tenantId: string;
  serviceId: string;
  /** Null for "any available". */
  staffId: string | null;
  /** The first and the last date, where the business is. */
  from: string;
  to: string;
  now: Date;
}

/** When customers can book a service. Only a suggestion: booking checks again. */
export async function findAvailability(
  db: Database,
  { tenantId, serviceId, staffId, from, to, now }: AvailabilityQuery,
): Promise<SharedSlot[]> {
  return db.withTenant(tenantId, async (tx) => {
    const service = await findBookableService(tx, serviceId);
    const business = await findBusiness(tx, tenantId);
    const staffIds = await findCandidates(tx, { tenantId, serviceId, staffId });
    return mergeSlots(await findFree(tx, business, { staffIds, service, from, to, now }));
  });
}

/** What the rules need to know about a business. */
export type BookingBusiness = Policies & {
  id: string;
  timezone: string;
  currency: string;
  /** Null while online booking is off. */
  publishedAt: Date | null;
  stripeAccountId: string | null;
  stripeAccountStatus: PaymentAccountStatus | null;
};

export async function findBusiness(tx: TenantTx, tenantId: string): Promise<BookingBusiness> {
  const business = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!business) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return business as BookingBusiness;
}

export async function findBookableService(tx: TenantTx, id: string): Promise<Service> {
  const service = await tx.service.findUnique({ where: { id } });
  if (!service?.active) {
    throw new DomainError('SERVICE_NOT_FOUND', 'This service does not exist.');
  }
  return service;
}

/** Who customers can book for a service, in the order of the calendar. */
export async function findCandidates(
  tx: TenantTx,
  { tenantId, serviceId, staffId }: Pick<AvailabilityQuery, 'tenantId' | 'serviceId' | 'staffId'>,
): Promise<string[]> {
  const staff = await tx.staff.findMany({
    where: {
      ...{ tenantId, active: true, bookable: true, services: { some: { serviceId } } },
      ...(staffId && { id: staffId }),
    },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  return staff.map(({ id }) => id);
}

interface FreeQuery {
  staffIds: string[];
  service: ServiceLength;
  from: string;
  to: string;
  now: Date;
  /** An appointment that is about to move, so its own time counts as free. */
  except?: string;
}

/** The free times of each person, in the order they were given. */
export async function findFree(
  tx: TenantTx,
  { id: tenantId, timezone, ...policies }: BookingBusiness,
  { staffIds, service, from, to, now, except }: FreeQuery,
): Promise<{ staffId: string; slots: Slot[] }[]> {
  const staffId = { in: staffIds };
  // The engine also looks at the days before and after, for what crosses midnight.
  const days = { from: addDays(from, -1), to: addDays(to, 1) };
  const workingTimeOf = await findWorkingTime(tx, { tenantId, timezone }, staffIds, days);
  const busy = await tx.appointment.findMany({
    where: {
      ...{ tenantId, staffId, ...takesTime(now) },
      ...(except && { id: { not: except } }),
      // One more day, because these days are in UTC and not where the business is.
      blockedFrom: { lt: toDay(addDays(to, 3)) },
      blockedTo: { gt: toDay(addDays(from, -2)) },
    },
    select: { staffId: true, blockedFrom: true, blockedTo: true },
  });

  return staffIds.map((id) => {
    const slots = findSlots({
      ...{ ...workingTimeOf(id), from, to, service, policies, now },
      busy: busy
        .filter((row) => row.staffId === id)
        .map((row) => ({ from: row.blockedFrom, to: row.blockedTo })),
    });
    return { staffId: id, slots };
  });
}

/** When people work on these days, with everything that decides it. */
export async function findWorkingTime(
  tx: TenantTx,
  { tenantId, timezone }: { tenantId: string; timezone: string },
  staffIds: string[],
  { from, to }: { from: string; to: string },
): Promise<(staffId: string) => WorkingTime> {
  const staffId = { in: staffIds };
  const [first, last] = [toDay(from), toDay(to)];
  const hours = await tx.workingHours.findMany({ where: { tenantId, staffId } });
  const overrides = await tx.scheduleOverride.findMany({
    where: { tenantId, staffId, date: { gte: first, lte: last } },
    orderBy: [{ date: 'asc' }, { startMin: 'asc' }],
  });
  const timeOff = await tx.timeOff.findMany({
    where: {
      ...{ tenantId, status: 'approved', startsOn: { lte: last }, endsOn: { gte: first } },
      OR: [{ staffId }, { staffId: null }],
    },
  });
  return (id) => {
    const isOwn = (row: { staffId: string | null }) => row.staffId === id;
    return {
      timeZone: timezone,
      hours: hours.filter(isOwn),
      overrides: groupByDate(overrides.filter(isOwn)),
      timeOff: timeOff
        .filter((row) => row.staffId === null || isOwn(row))
        .map(({ startsOn, endsOn, startMin, endMin }) => ({
          ...{ startsOn: fromDay(startsOn), endsOn: fromDay(endsOn), startMin, endMin },
        })),
    };
  };
}

/** Holds that ran out do not count, also before the worker has expired them. */
export const takesTime = (now: Date) => ({
  OR: [{ status: 'confirmed' as const }, { status: 'held' as const, holdExpiresAt: { gt: now } }],
});

/** The first of those who have the fewest appointments on the day of this moment. */
export async function findLeastBusy(
  tx: TenantTx,
  { id: tenantId, timezone }: BookingBusiness,
  { staffIds, startsAt, now }: { staffIds: string[]; startsAt: Date; now: Date },
): Promise<string | undefined> {
  if (staffIds.length < 2) return staffIds[0];
  const date = dateIn(timezone, startsAt);
  const nearby = await tx.appointment.findMany({
    where: {
      ...{ tenantId, staffId: { in: staffIds } },
      startsAt: { gte: toDay(addDays(date, -1)), lt: toDay(addDays(date, 2)) },
      OR: [...takesTime(now).OR, { status: { in: ['completed', 'no_show'] } }],
    },
    select: { staffId: true, startsAt: true },
  });
  const counts = new Map(staffIds.map((id) => [id, 0]));
  for (const row of nearby) {
    if (dateIn(timezone, row.startsAt) !== date) continue;
    counts.set(row.staffId, (counts.get(row.staffId) ?? 0) + 1);
  }
  const fewest = Math.min(...counts.values());
  return staffIds.find((id) => counts.get(id) === fewest);
}
