import type { Database, TenantTx } from '@bookly/db';
import {
  addDays,
  countDays,
  dateIn,
  weekdayOf,
  type CalendarQuery,
  type CalendarResponse,
} from '@bookly/shared';
import { findBusiness, findWorkingTime, takesTime } from './availability.js';
import { fromDay, toDay } from './days.js';
import { DomainError } from './errors.js';
import type { ScheduleActor } from './schedules.js';

type CalendarStaff = Omit<CalendarResponse['staff'][number], 'photoUrl'> & {
  photoKey: string | null;
};
export type Calendar = Omit<CalendarResponse, 'staff'> & { staff: CalendarStaff[] };

/**
 * What happens on these days. Owners and admins see everyone, people with the role
 * staff only themselves and without the email of customers.
 */
export async function getCalendar(
  db: Database,
  actor: ScheduleActor,
  { from, to, staffId }: CalendarQuery,
): Promise<Calendar> {
  const { tenantId, now } = actor;
  return db.withTenant(tenantId, async (tx) => {
    const { isManager, own } = await findViewer(tx, actor);
    if (!isManager && staffId && staffId !== own) {
      throw new DomainError('ROLE_NOT_ALLOWED', 'Your role does not allow this.');
    }
    const { timezone } = await findBusiness(tx, tenantId);
    const everyone = await tx.staff.findMany({
      // Nobody has an empty ID: without a profile there is nothing to see.
      where: { tenantId, ...(!isManager && { id: { in: own ? [own] : [] } }) },
      orderBy: [{ active: 'desc' }, { position: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, photoKey: true, active: true },
    });
    if (staffId && !everyone.some(({ id }) => id === staffId)) {
      throw new DomainError('STAFF_NOT_FOUND', 'This person does not exist.');
    }

    const found = await tx.appointment.findMany({
      where: {
        ...{ tenantId, staffId: { in: everyone.map(({ id }) => id) } },
        // One more day on each side, because these days are in UTC.
        startsAt: { lt: toDay(addDays(to, 2)) },
        endsAt: { gt: toDay(addDays(from, -1)) },
        OR: [...takesTime(now).OR, { status: { in: ['completed', 'cancelled', 'no_show'] } }],
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      include: {
        service: { select: { name: true } },
        customer: { select: { name: true, phone: true, email: true } },
      },
    });
    const inRange = found.filter(
      ({ startsAt, endsAt }) =>
        dateIn(timezone, startsAt) <= to &&
        // What ends at midnight is not on the next day.
        dateIn(timezone, new Date(endsAt.getTime() - 1)) >= from,
    );
    const staff = everyone.filter(
      ({ id, active }) => active || inRange.some((appointment) => appointment.staffId === id),
    );
    const shown = staffId ? [staffId] : staff.map(({ id }) => id);

    const timeOff = await tx.timeOff.findMany({
      where: {
        ...{ tenantId, status: 'approved' },
        ...{ startsOn: { lte: toDay(to) }, endsOn: { gte: toDay(from) } },
        OR: [{ staffId: { in: shown } }, { staffId: null }],
      },
      orderBy: [{ startsOn: 'asc' }, { startMin: 'asc' }, { id: 'asc' }],
    });
    const working = staff.filter(({ id, active }) => active && shown.includes(id));
    return {
      ...{ timezone, today: dateIn(timezone, now), staff },
      appointments: inRange
        .filter((appointment) => shown.includes(appointment.staffId))
        .map((appointment) => toAppointment(appointment, isManager)),
      timeOff: timeOff.map((row) => ({
        ...{ staffId: row.staffId, startsOn: fromDay(row.startsOn), endsOn: fromDay(row.endsOn) },
        ...{ startMin: row.startMin, endMin: row.endMin },
      })),
      hours: await findHours(
        tx,
        { tenantId, timezone },
        working.map(({ id }) => id),
        { from, to },
      ),
    };
  });
}

/** The role is read here again, so nobody can forget it. */
async function findViewer(tx: TenantTx, { tenantId, userId }: ScheduleActor) {
  const member = await tx.membership.findFirst({
    where: { tenantId, userId },
    include: { staff: { select: { id: true } } },
  });
  if (!member) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return { isManager: member.role !== 'staff', own: member.staff?.id };
}

interface Row {
  id: string;
  staffId: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  blockedFrom: Date;
  blockedTo: Date;
  holdExpiresAt: Date | null;
  priceMinor: number;
  currency: string;
  service: { name: string };
  customer: { name: string; phone: string | null; email: string | null };
}

function toAppointment(row: Row, withEmail: boolean): Calendar['appointments'][number] {
  const { id, staffId, priceMinor, currency, customer } = row;
  const status = row.status as Calendar['appointments'][number]['status'];
  return {
    ...{ id, staffId, status, priceMinor, currency, service: row.service.name },
    ...{ startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() },
    ...{ blockedFrom: row.blockedFrom.toISOString(), blockedTo: row.blockedTo.toISOString() },
    holdExpiresAt: status === 'held' ? (row.holdExpiresAt?.toISOString() ?? null) : null,
    customer: {
      ...{ name: customer.name, phone: customer.phone },
      ...(withEmail && { email: customer.email }),
    },
  };
}

/** Time off does not count: the calendar shows it inside the usual hours. */
async function findHours(
  tx: TenantTx,
  business: { tenantId: string; timezone: string },
  staffIds: string[],
  days: { from: string; to: string },
): Promise<Calendar['hours']> {
  const workingTimeOf = await findWorkingTime(tx, business, staffIds, days);
  const dates = Array.from({ length: countDays(days.from, days.to) }, (_, day) =>
    addDays(days.from, day),
  );
  const shifts = staffIds.flatMap((id) => {
    const { hours, overrides } = workingTimeOf(id);
    return dates.flatMap(
      (date) =>
        overrides.find((override) => override.date === date)?.shifts ??
        hours.filter(({ weekday }) => weekday === weekdayOf(date)),
    );
  });
  if (shifts.length === 0) return null;
  return {
    startMin: Math.min(...shifts.map(({ startMin }) => startMin)),
    endMin: Math.max(...shifts.map(({ endMin }) => endMin)),
  };
}
