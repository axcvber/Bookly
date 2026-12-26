import { isForeignKeyViolation, type Database, type TenantTx } from '@bookly/db';
import type { MoveDirection, SaveStaffInput, StaffResponse } from '@bookly/shared';
import { setServicesOfStaff } from './assignments.js';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';
import { beyond } from './services.js';

export type Staff = Omit<StaffResponse, 'photoUrl'> & { photoKey: string | null };

const withDetails = {
  services: { orderBy: { createdAt: 'asc' as const } },
  _count: { select: { hours: true } },
  // One is enough to know whether there are any.
  appointments: { select: { id: true }, take: 1 },
};

/** Monday to Friday, 09:00 to 17:00. */
const firstHours = [1, 2, 3, 4, 5].map((weekday) => ({
  ...{ weekday, startMin: 9 * 60, endMin: 17 * 60 },
}));

/** Everyone in the order of the calendar, including archived people. */
export async function listStaff(db: Database, tenantId: string): Promise<Staff[]> {
  const staff = await db.withTenant(tenantId, (tx) =>
    tx.staff.findMany({
      where: { tenantId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      include: withDetails,
    }),
  );
  return staff.map(toStaff);
}

/** The profile of someone who signs in, if they have one. */
export async function findOwnStaff(db: Database, actor: Actor): Promise<Staff | null> {
  const { tenantId, userId } = actor;
  const staff = await db.withTenant(tenantId, (tx) =>
    tx.staff.findFirst({ where: { tenantId, membership: { userId } }, include: withDetails }),
  );
  return staff && toStaff(staff);
}

export async function createStaff(
  db: Database,
  actor: Actor,
  { serviceIds, ...data }: SaveStaffInput,
): Promise<Staff> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    if (data.membershipId) await assertLoginIsFree(tx, tenantId, data.membershipId);
    const position = await nextPosition(tx, tenantId);
    const { id } = await tx.staff.create({ data: { ...data, tenantId, position } });
    await setServicesOfStaff(tx, tenantId, id, serviceIds);
    await tx.workingHours.createMany({
      data: firstHours.map((shift) => ({ ...shift, tenantId, staffId: id })),
    });
    await audit(tx, actor, 'staff.created', id);
    return findStaff(tx, id);
  });
}

export async function updateStaff(
  db: Database,
  actor: Actor,
  staffId: string,
  { serviceIds, ...data }: SaveStaffInput,
): Promise<Staff> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = await findStaff(tx, staffId);
    if (data.membershipId) await assertLoginIsFree(tx, tenantId, data.membershipId, staffId);
    const names = Object.keys(data) as (keyof typeof data)[];
    const fields: string[] = names.filter((name) => data[name] !== before[name]);
    if (fields.length > 0) await tx.staff.update({ where: { id: staffId }, data });
    if (await setServicesOfStaff(tx, tenantId, staffId, serviceIds)) fields.push('services');
    if (fields.length > 0) await audit(tx, actor, 'staff.changed', staffId, { fields });
    return findStaff(tx, staffId);
  });
}

export async function setStaffBookable(
  db: Database,
  actor: Actor,
  staffId: string,
  bookable: boolean,
): Promise<Staff> {
  return db.withTenant(actor.tenantId, async (tx) => {
    await lockBusiness(tx, actor.tenantId);
    const before = await findStaff(tx, staffId);
    if (before.bookable === bookable) return before;
    await tx.staff.update({ where: { id: staffId }, data: { bookable } });
    await audit(tx, actor, 'staff.bookable_changed', staffId, { bookable });
    return { ...before, bookable };
  });
}

/** Returns the key of the photo that is no longer used, to delete its file. */
export async function setStaffPhoto(
  db: Database,
  actor: Actor,
  staffId: string,
  photoKey: string | null,
): Promise<{ staff: Staff; unusedKey: string | null }> {
  return db.withTenant(actor.tenantId, async (tx) => {
    await lockBusiness(tx, actor.tenantId);
    const before = await findStaff(tx, staffId);
    if (before.photoKey === photoKey) return { staff: before, unusedKey: null };
    await tx.staff.update({ where: { id: staffId }, data: { photoKey } });
    await audit(tx, actor, `staff.photo_${photoKey ? 'changed' : 'removed'}`, staffId);
    return { staff: { ...before, photoKey }, unusedKey: before.photoKey };
  });
}

/** Changes places with the next one who is not archived. The first and last one stay. */
export async function moveStaff(
  db: Database,
  actor: Actor,
  staffId: string,
  direction: MoveDirection,
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    await findStaff(tx, staffId);
    const { position } = await tx.staff.findUniqueOrThrow({ where: { id: staffId } });
    const neighbour = await tx.staff.findFirst({
      where: { tenantId, active: true, position: beyond(position, direction) },
      orderBy: { position: direction === 'up' ? 'desc' : 'asc' },
    });
    if (!neighbour) return;
    await tx.staff.update({ where: { id: staffId }, data: { position: neighbour.position } });
    await tx.staff.update({ where: { id: neighbour.id }, data: { position } });
    await audit(tx, actor, 'staff.moved', staffId, { direction });
  });
}

/**
 * Archives or restores. Safe to repeat. Archiving frees the login for another
 * profile; what that person may do in Bookly does not change.
 */
export async function setStaffActive(
  db: Database,
  actor: Actor,
  staffId: string,
  active: boolean,
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = await findStaff(tx, staffId);
    if (before.active === active) return;
    await tx.staff.update({
      where: { id: staffId },
      data: active
        ? { active, position: await nextPosition(tx, tenantId) }
        : { active, membershipId: null },
    });
    await audit(tx, actor, active ? 'staff.restored' : 'staff.archived', staffId);
  });
}

/**
 * For people added by mistake: only archived ones who never had an appointment. The
 * database refuses everyone else, too. Returns the key of the photo, to delete its file.
 */
export async function deleteStaff(
  db: Database,
  actor: Actor,
  staffId: string,
): Promise<{ unusedKey: string | null }> {
  const { tenantId } = actor;
  const hasAppointments = () =>
    new DomainError('STAFF_HAS_APPOINTMENTS', 'People with appointments can only be archived.');
  try {
    return await db.withTenant(tenantId, async (tx) => {
      await lockBusiness(tx, tenantId);
      const before = await findStaff(tx, staffId);
      if (before.active) {
        throw new DomainError('STAFF_NOT_ARCHIVED', 'Archive this person before deleting them.');
      }
      if (before.hasAppointments) throw hasAppointments();
      await tx.staff.delete({ where: { id: staffId } });
      await audit(tx, actor, 'staff.deleted', staffId);
      return { unusedKey: before.photoKey };
    });
  } catch (error) {
    // Someone was booked at the same moment.
    if (isForeignKeyViolation(error)) throw hasAppointments();
    throw error;
  }
}

export async function findStaff(tx: TenantTx, id: string): Promise<Staff> {
  const staff = await tx.staff.findUnique({ where: { id }, include: withDetails });
  if (!staff) throw new DomainError('STAFF_NOT_FOUND', 'This person does not exist.');
  return toStaff(staff);
}

async function assertLoginIsFree(
  tx: TenantTx,
  tenantId: string,
  membershipId: string,
  /** Who may already have it. */
  staffId?: string,
): Promise<void> {
  if (!(await tx.membership.count({ where: { id: membershipId } }))) {
    throw new DomainError('MEMBER_NOT_FOUND', 'This person is not on the team.');
  }
  const owner = await tx.staff.findFirst({ where: { tenantId, membershipId } });
  if (owner && owner.id !== staffId) {
    throw new DomainError('LOGIN_TAKEN', 'This login already belongs to another staff member.');
  }
}

async function nextPosition(tx: TenantTx, tenantId: string): Promise<number> {
  const { _max } = await tx.staff.aggregate({ where: { tenantId }, _max: { position: true } });
  return (_max.position ?? 0) + 1;
}

function audit(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  action: string,
  staffId: string,
  data: Record<string, string | boolean | string[]> = {},
) {
  return tx.auditLogEntry.create({
    data: { tenantId, actor: `user:${userId}`, action, target: `staff:${staffId}`, data },
  });
}

function toStaff({
  services,
  _count,
  appointments,
  ...staff
}: Omit<Staff, 'serviceIds' | 'hasHours' | 'hasAppointments'> & {
  services: { serviceId: string }[];
  _count: { hours: number };
  appointments: unknown[];
}): Staff {
  const { id, name, title, photoKey, membershipId, bookable, active } = staff;
  const serviceIds = services.map(({ serviceId }) => serviceId);
  const hasHours = _count.hours > 0;
  const hasAppointments = appointments.length > 0;
  return {
    ...{ id, name, title, photoKey, membershipId, bookable, active },
    ...{ serviceIds, hasHours, hasAppointments },
  };
}
