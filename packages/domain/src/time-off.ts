import type { Database, TenantTx } from '@bookly/db';
import type {
  HolidayResponse,
  SaveTimeOffInput,
  TimeOffRequestListResponse,
  TimeOffResponse,
} from '@bookly/shared';
import { toDay } from './days.js';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';
import { planTimeOffDecided, planTimeOffRequested } from './notifications.js';
import { changeWorkingTime } from './overlaps.js';
import {
  assertMayUse,
  assertNotOver,
  auditSchedule,
  byDate,
  todayOf,
  toHoliday,
  toTimeOff,
  type ScheduleActor,
  type ScheduleChanger,
} from './schedules.js';

/** Counts at once when an owner or admin adds it. Everyone else asks for it. */
export async function addTimeOff(
  db: Database,
  actor: ScheduleChanger,
  staffId: string,
  input: SaveTimeOffInput,
): Promise<TimeOffResponse> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const { isManager } = await assertMayUse(tx, actor, staffId);
    await assertNotOver(tx, actor, input.endsOn);
    const status = isManager ? 'approved' : 'pending';
    const create = () =>
      tx.timeOff.create({ data: { ...toColumns(input), tenantId, staffId, status } });
    // A request changes nothing yet, and must not show who has booked.
    const created = isManager
      ? await changeWorkingTime(tx, actor, staffId, create)
      : await create();
    await audit(tx, actor, isManager ? 'added' : 'requested', created.id);
    if (!isManager) await planTimeOffRequested(tx, created, actor);
    return toTimeOff(created);
  });
}

/** Only for owners and admins, so what they save is approved. */
export async function updateTimeOff(
  db: Database,
  actor: ScheduleChanger,
  { staffId, timeOffId }: { staffId: string; timeOffId: string },
  input: SaveTimeOffInput,
): Promise<TimeOffResponse> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = await find(tx, { id: timeOffId, staffId });
    await assertNotOver(tx, actor, input.endsOn);
    const data = { ...toColumns(input), status: 'approved' as const };
    const updated = await changeWorkingTime(tx, actor, staffId, () =>
      tx.timeOff.update({ where: { id: timeOffId }, data }),
    );
    await audit(tx, actor, 'changed', timeOffId);
    if (before.status !== 'approved') await planTimeOffDecided(tx, updated, actor);
    return toTimeOff(updated);
  });
}

/** People with the role staff may take back their own, until it is approved. */
export async function removeTimeOff(
  db: Database,
  actor: Actor,
  { staffId, timeOffId }: { staffId: string; timeOffId: string },
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const { isManager } = await assertMayUse(tx, actor, staffId);
    const { status } = await find(tx, { id: timeOffId, staffId });
    if (!isManager && status === 'approved') throw decided();
    await tx.timeOff.delete({ where: { id: timeOffId } });
    await audit(tx, actor, 'removed', timeOffId);
  });
}

/** What still needs a decision, from today on. */
export async function listTimeOffRequests(
  db: Database,
  actor: ScheduleActor,
): Promise<TimeOffRequestListResponse['requests']> {
  const { tenantId } = actor;
  const rows = await db.withTenant(tenantId, async (tx) =>
    tx.timeOff.findMany({
      where: {
        ...{ tenantId, status: 'pending', staff: { active: true } },
        endsOn: { gte: toDay(await todayOf(tx, actor)) },
      },
      orderBy: byDate,
      include: { staff: { select: { id: true, name: true } } },
    }),
  );
  return rows.flatMap(({ staff, ...row }) =>
    staff ? [{ ...toHoliday(row), staffId: staff.id, staffName: staff.name }] : [],
  );
}

/** Repeating the same decision is fine. */
export async function decideTimeOff(
  db: Database,
  actor: ScheduleChanger,
  timeOffId: string,
  status: 'approved' | 'declined',
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = await find(tx, { id: timeOffId, staffId: { not: null } });
    if (before.status === status) return;
    if (before.status !== 'pending') throw decided();
    const after = await changeWorkingTime(tx, actor, before.staffId, () =>
      tx.timeOff.update({ where: { id: timeOffId }, data: { status } }),
    );
    await audit(tx, actor, status, timeOffId);
    await planTimeOffDecided(tx, after, actor);
  });
}

/** Days on which the whole business is closed, from today on. */
export async function listHolidays(db: Database, actor: ScheduleActor): Promise<HolidayResponse[]> {
  const { tenantId } = actor;
  const rows = await db.withTenant(tenantId, async (tx) =>
    tx.timeOff.findMany({
      where: { tenantId, staffId: null, endsOn: { gte: toDay(await todayOf(tx, actor)) } },
      orderBy: byDate,
    }),
  );
  return rows.map(toHoliday);
}

export async function saveHoliday(
  db: Database,
  actor: ScheduleChanger,
  /** Null for a new one. */
  id: string | null,
  input: SaveTimeOffInput,
): Promise<HolidayResponse> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    if (id) await find(tx, { id, staffId: null });
    await assertNotOver(tx, actor, input.endsOn);
    const data = toColumns(input);
    const saved = await changeWorkingTime(tx, actor, null, () =>
      id
        ? tx.timeOff.update({ where: { id }, data })
        : tx.timeOff.create({ data: { ...data, tenantId, status: 'approved' } }),
    );
    await audit(tx, actor, id ? 'changed' : 'added', saved.id, 'holiday');
    return toHoliday(saved);
  });
}

export async function removeHoliday(db: Database, actor: Actor, id: string): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    await find(tx, { id, staffId: null });
    await tx.timeOff.delete({ where: { id } });
    await audit(tx, actor, 'removed', id, 'holiday');
  });
}

/** Always says whose it has to be, so that an ID of something else is not found. */
async function find(tx: TenantTx, where: { id: string; staffId: string | null | { not: null } }) {
  const timeOff = await tx.timeOff.findFirst({ where });
  if (!timeOff) throw new DomainError('TIME_OFF_NOT_FOUND', 'This time off does not exist.');
  return timeOff;
}

const decided = () => new DomainError('TIME_OFF_DECIDED', 'This request was already decided.');

const toColumns = ({ startsOn, endsOn, startMin, endMin, reason }: SaveTimeOffInput) => ({
  ...{ startsOn: toDay(startsOn), endsOn: toDay(endsOn), startMin, endMin, reason },
});

const audit = (
  tx: TenantTx,
  actor: Actor,
  what: string,
  id: string,
  kind: 'time_off' | 'holiday' = 'time_off',
) => auditSchedule(tx, actor, `${kind}.${what}`, `${kind}:${id}`);
