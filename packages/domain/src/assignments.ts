import type { TenantTx } from '@bookly/db';
import { DomainError } from './errors.js';

// Who offers which service. Both forms show only what is not archived, so links to
// the rest stay as they are. Call these after lockBusiness. They return whether
// anything changed.

export async function setServicesOfStaff(
  tx: TenantTx,
  tenantId: string,
  staffId: string,
  serviceIds: string[],
): Promise<boolean> {
  const ids = [...new Set(serviceIds)];
  const services = await tx.service.findMany({ where: { tenantId, id: { in: ids } } });
  if (services.length < ids.length) {
    throw new DomainError('SERVICE_NOT_FOUND', 'One of these services does not exist.');
  }
  const removed = await tx.staffService.deleteMany({
    where: { tenantId, staffId, serviceId: { notIn: ids }, service: { active: true } },
  });
  const added = await tx.staffService.createMany({
    data: services
      .filter(({ active }) => active)
      .map(({ id }) => ({ tenantId, staffId, serviceId: id })),
    skipDuplicates: true,
  });
  return removed.count + added.count > 0;
}

export async function setStaffOfService(
  tx: TenantTx,
  tenantId: string,
  serviceId: string,
  staffIds: string[],
): Promise<boolean> {
  const ids = [...new Set(staffIds)];
  const staff = await tx.staff.findMany({ where: { tenantId, id: { in: ids } } });
  if (staff.length < ids.length) {
    throw new DomainError('STAFF_NOT_FOUND', 'One of these people does not exist.');
  }
  const removed = await tx.staffService.deleteMany({
    where: { tenantId, serviceId, staffId: { notIn: ids }, staff: { active: true } },
  });
  const added = await tx.staffService.createMany({
    data: staff
      .filter(({ active }) => active)
      .map(({ id }) => ({ tenantId, serviceId, staffId: id })),
    skipDuplicates: true,
  });
  return removed.count + added.count > 0;
}
