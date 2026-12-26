import { createHash } from 'node:crypto';
import type { TenantTx } from '@bookly/db';
import { findOutside } from '@bookly/scheduling';
import { addDays, dateIn } from '@bookly/shared';
import { findWorkingTime, takesTime } from './availability.js';
import { OverlapsError } from './errors.js';
import type { ScheduleChanger } from './schedules.js';

/** More would only make the answer long. The number is always complete. */
const MAX_LISTED = 50;

/**
 * Runs a change of the schedule. If it leaves appointments outside the working time
 * that were inside before, it throws them, which undoes the change. The caller can
 * accept exactly this list. Lock the business first, so that nobody books meanwhile.
 */
export async function changeWorkingTime<T>(
  tx: TenantTx,
  { tenantId, now, acceptedOverlaps }: ScheduleChanger,
  /** Null for everyone, as with a holiday. */
  staffId: string | null,
  change: () => Promise<T>,
): Promise<T> {
  const appointments = await tx.appointment.findMany({
    where: {
      ...{ tenantId, ...(staffId && { staffId }), endsAt: { gt: now } },
      ...takesTime(now),
    },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    include: {
      service: { select: { name: true } },
      customer: { select: { name: true } },
      staff: { select: { name: true } },
    },
  });
  if (appointments.length === 0) return change();

  const { timezone } = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  const staffIds = [...new Set(appointments.map((appointment) => appointment.staffId))];
  // Text such as 2026-12-28 sorts like the dates.
  const dates = appointments
    .flatMap(({ blockedFrom, blockedTo }) => [blockedFrom, blockedTo])
    .map((moment) => dateIn(timezone, moment))
    .toSorted();
  const days = { from: addDays(dates[0] ?? '', -1), to: addDays(dates.at(-1) ?? '', 1) };
  const outside = async () => {
    const workingTimeOf = await findWorkingTime(tx, { tenantId, timezone }, staffIds, days);
    const found = staffIds.flatMap((id) =>
      findOutside({
        ...workingTimeOf(id),
        appointments: appointments.filter((appointment) => appointment.staffId === id),
      }),
    );
    return new Set(found);
  };

  const before = await outside();
  const result = await change();
  const after = await outside();
  const added = appointments.filter((item) => after.has(item) && !before.has(item));
  if (added.length === 0) return result;
  const key = keyOf(added);
  if (key === acceptedOverlaps) return result;
  throw new OverlapsError({
    ...{ count: added.length, key, timezone },
    first: added.slice(0, MAX_LISTED).map(({ startsAt, endsAt, service, customer, staff }) => ({
      ...{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      ...{ service: service.name, customer: customer.name, staff: staff.name },
    })),
  });
}

/** Another one as soon as an appointment is added, gone or moved. */
const keyOf = (appointments: { id: string; startsAt: Date; staffId: string }[]) =>
  createHash('sha256')
    .update(appointments.map((a) => `${a.id} ${a.staffId} ${a.startsAt.toISOString()}`).join())
    .digest('base64url');
