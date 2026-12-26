import type { Database, TenantTx } from '@bookly/db';
import {
  dateIn,
  type HolidayResponse,
  type ScheduleResponse,
  type Shift,
  type TimeOffResponse,
  type WeeklyShift,
} from '@bookly/shared';
import { fromDay, groupByDate, toDay } from './days.js';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';
import { changeWorkingTime } from './overlaps.js';
import { findStaff } from './staff.js';

/** What everything around schedules needs to know. */
export interface ScheduleActor extends Actor {
  now: Date;
}

/** Who changes when someone works. */
export interface ScheduleChanger extends ScheduleActor {
  /** The key of the appointments that may end up outside, see `changeWorkingTime`. */
  acceptedOverlaps?: string | undefined;
}

/** Everything that decides when someone works, from today on. */
export async function getSchedule(
  db: Database,
  actor: ScheduleActor,
  staffId: string,
): Promise<ScheduleResponse> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    await assertMayUse(tx, actor, staffId);
    const today = toDay(await todayOf(tx, actor));
    const hours = await tx.workingHours.findMany({
      where: { tenantId, staffId },
      orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }],
    });
    const overrides = await tx.scheduleOverride.findMany({
      where: { tenantId, staffId, date: { gte: today } },
      orderBy: [{ date: 'asc' }, { startMin: 'asc' }],
    });
    const timeOff = await tx.timeOff.findMany({
      where: { tenantId, staffId, endsOn: { gte: today } },
      orderBy: byDate,
    });
    const holidays = await tx.timeOff.findMany({
      where: { tenantId, staffId: null, endsOn: { gte: today } },
      orderBy: byDate,
    });
    return {
      hours: hours.map(({ weekday, startMin, endMin }) => ({ weekday, startMin, endMin })),
      overrides: groupByDate(overrides),
      timeOff: timeOff.map(toTimeOff),
      holidays: holidays.map(toHoliday),
    };
  });
}

export async function setWeeklyHours(
  db: Database,
  actor: ScheduleChanger,
  staffId: string,
  hours: WeeklyShift[],
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    await findStaff(tx, staffId);
    await changeWorkingTime(tx, actor, staffId, async () => {
      await tx.workingHours.deleteMany({ where: { tenantId, staffId } });
      await tx.workingHours.createMany({
        data: hours.map(({ weekday, startMin, endMin }) => ({
          ...{ tenantId, staffId, weekday, startMin, endMin },
        })),
      });
    });
    await auditSchedule(tx, actor, 'staff.hours_changed', `staff:${staffId}`);
  });
}

/** Replaces what the date had before. Without shifts it is a free day. */
export async function setOverride(
  db: Database,
  actor: ScheduleChanger,
  staffId: string,
  { date, shifts }: { date: string; shifts: Shift[] },
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    await findStaff(tx, staffId);
    await assertNotOver(tx, actor, date);
    const row = { tenantId, staffId, date: toDay(date) };
    await changeWorkingTime(tx, actor, staffId, async () => {
      await tx.scheduleOverride.deleteMany({ where: row });
      await tx.scheduleOverride.createMany({
        data:
          shifts.length > 0
            ? shifts.map(({ startMin, endMin }) => ({ ...row, startMin, endMin }))
            : [{ ...row, closed: true }],
      });
    });
    await auditSchedule(tx, actor, 'staff.override_saved', `staff:${staffId}`, { date });
  });
}

/** Safe to repeat. */
export async function removeOverride(
  db: Database,
  actor: ScheduleChanger,
  staffId: string,
  date: string,
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    await findStaff(tx, staffId);
    const { count } = await changeWorkingTime(tx, actor, staffId, () =>
      tx.scheduleOverride.deleteMany({ where: { tenantId, staffId, date: toDay(date) } }),
    );
    if (count === 0) return;
    await auditSchedule(tx, actor, 'staff.override_removed', `staff:${staffId}`, { date });
  });
}

/**
 * Owners and admins may use every schedule, people with the role staff only their
 * own. They get the same answer for a colleague and for someone who does not exist.
 */
export async function assertMayUse(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  staffId: string,
): Promise<{ isManager: boolean }> {
  const member = await tx.membership.findFirst({
    where: { tenantId, userId },
    include: { staff: { select: { id: true } } },
  });
  if (!member) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  const isManager = member.role !== 'staff';
  if (isManager) await findStaff(tx, staffId);
  else if (member.staff?.id !== staffId) {
    throw new DomainError('ROLE_NOT_ALLOWED', 'Your role does not allow this.');
  }
  return { isManager };
}

/** What is over would disappear from the list at once. */
export async function assertNotOver(tx: TenantTx, actor: ScheduleActor, lastDay: string) {
  if (lastDay < (await todayOf(tx, actor))) {
    throw new DomainError('DATE_IN_PAST', 'This date is already over.');
  }
}

/** The date where the business is. */
export async function todayOf(tx: TenantTx, { tenantId, now }: ScheduleActor): Promise<string> {
  const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  return dateIn(timezone, now);
}

export const byDate = [{ startsOn: 'asc' as const }, { startMin: 'asc' as const }];

type TimeOffRow = Omit<TimeOffResponse, 'startsOn' | 'endsOn'> & { startsOn: Date; endsOn: Date };

export const toHoliday = (row: Omit<TimeOffRow, 'status'>): HolidayResponse => ({
  id: row.id,
  startsOn: fromDay(row.startsOn),
  endsOn: fromDay(row.endsOn),
  startMin: row.startMin,
  endMin: row.endMin,
  reason: row.reason,
});

export const toTimeOff = (row: TimeOffRow): TimeOffResponse => ({
  ...toHoliday(row),
  status: row.status,
});

/** Never with a reason: it can say something about someone's health. */
export async function auditSchedule(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  action: string,
  target: string,
  data: Record<string, string> = {},
): Promise<void> {
  await tx.auditLogEntry.create({
    data: { tenantId, actor: `user:${userId}`, action, target, data },
  });
}
