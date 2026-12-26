import type { TenantTx } from '@bookly/db';

// Always lock in this order, or two transactions can wait for each other forever:
// the business, then staff by ID, then the appointment, then the customer.

/**
 * Makes changes within one business run one after another. Read everything the
 * change depends on after this, so that the rules see the latest state.
 */
export async function lockBusiness(tx: TenantTx, tenantId: string): Promise<void> {
  await tx.$queryRaw`select id from app.tenants where id = ${tenantId}::uuid for no key update`;
}

/**
 * For bookings: many can run at the same time, but settings, services and schedules
 * cannot change until they are done.
 */
export async function shareBusiness(tx: TenantTx, tenantId: string): Promise<void> {
  await tx.$queryRaw`select id from app.tenants where id = ${tenantId}::uuid for share`;
}

/**
 * Bookings for the same person wait for each other. Without this, two that overlap
 * would each wait for the other one in the constraint, until PostgreSQL stops one.
 */
export async function lockStaff(tx: TenantTx, staffIds: string[]): Promise<void> {
  await tx.$queryRaw`
    select id from app.staff where id = any(${staffIds}::uuid[]) order by id for no key update`;
}

export async function lockAppointment(tx: TenantTx, id: string): Promise<void> {
  await tx.$queryRaw`select id from app.appointments where id = ${id}::uuid for update`;
}

/** So that bookings with the same email are counted one after another. */
export async function lockCustomer(tx: TenantTx, id: string): Promise<void> {
  await tx.$queryRaw`select id from app.customers where id = ${id}::uuid for no key update`;
}
