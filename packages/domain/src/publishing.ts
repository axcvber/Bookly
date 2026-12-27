import type { Database, TenantTx } from '@bookly/db';
import type { SetupResponse } from '@bookly/shared';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';

export async function getSetup(db: Database, tenantId: string): Promise<SetupResponse> {
  return db.withTenant(tenantId, (tx) => readSetup(tx, tenantId));
}

/**
 * Lets customers book online, or stops it. Appointments that exist stay as they are,
 * and their customers can still move and cancel them. Safe to repeat.
 */
export async function setPublished(
  db: Database,
  { tenantId, userId, now }: Actor & { now: Date },
  isPublished: boolean,
): Promise<SetupResponse> {
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = await readSetup(tx, tenantId);
    if (before.isPublished === isPublished) return before;
    if (isPublished && !(before.hasServices && before.hasStaff)) {
      throw new DomainError('SETUP_INCOMPLETE', 'Nobody could book anything yet.');
    }
    const data = { publishedAt: isPublished ? now : null };
    await tx.tenant.update({ where: { id: tenantId }, data });
    await tx.auditLogEntry.create({
      data: {
        ...{ tenantId, actor: `user:${userId}`, target: `tenant:${tenantId}` },
        action: isPublished ? 'business.published' : 'business.unpublished',
      },
    });
    return { ...before, isPublished };
  });
}

async function readSetup(tx: TenantTx, tenantId: string): Promise<SetupResponse> {
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  const services = await tx.service.count({ where: { tenantId, active: true } });
  const staff = await tx.staff.count({
    where: {
      ...{ tenantId, active: true, bookable: true, hours: { some: {} } },
      services: { some: { service: { active: true } } },
    },
  });
  return {
    ...{ isPublished: tenant.publishedAt !== null, hasServices: services > 0 },
    hasStaff: staff > 0,
  };
}

export const onlineBookingOff = () =>
  new DomainError('ONLINE_BOOKING_OFF', 'This business does not take online bookings right now.');
