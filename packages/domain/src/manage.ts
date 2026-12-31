import type { Appointment, Database } from '@bookly/db';
import {
  addDays,
  dateIn,
  policySnapshotSchema,
  type AvailabilityResponse,
  type ManagedState,
  type ManageResponse,
  type MoveAppointmentInput,
  type MoveAvailabilityInput,
} from '@bookly/shared';
import { notChangeable } from './appointment-states.js';
import {
  cancelAppointment,
  customerCanCancel,
  customerCanMove,
  freeUntil,
  rescheduleAppointment,
} from './appointments.js';
import { lengthOf } from './appointment-parts.js';
import { findBusiness, findCandidates, findFree } from './availability.js';
import { findTimesOrNext } from './booking-page.js';
import { DomainError } from './errors.js';
import { hashToken } from './link-token.js';
import { paidMinorOf } from './paid.js';

// What a customer can do with the link of an appointment. Whoever has it can do this,
// so it never says who the customer is.

type Person = { id: string; name: string; photoKey: string | null };
export type ManagedAppointment = Omit<ManageResponse, 'staff' | 'staffChoices' | 'business'> & {
  staff: Person;
  staffChoices: Person[];
  business: Omit<ManageResponse['business'], 'logoUrl' | 'coverUrl'> & {
    logoKey: string | null;
    coverKey: string | null;
  };
};

const notFound = () => new DomainError('APPOINTMENT_NOT_FOUND', 'This appointment does not exist.');

/** The same answer for an unknown link and one that cannot exist. */
async function findByToken(db: Database, token: string) {
  const found = await db.findAppointmentByManageTokenHash(hashToken(token));
  if (!found) throw notFound();
  return found;
}

export async function getManagedAppointment(
  db: Database,
  token: string,
  now: Date,
): Promise<ManagedAppointment> {
  const { appointmentId: id, tenantId } = await findByToken(db, token);
  return db.withTenant(tenantId, async (tx) => {
    const found = await tx.appointment.findUnique({
      where: { id },
      include: { service: { select: { name: true } }, staff: true, payment: true },
    });
    if (!found) throw notFound();
    const { service, staff, payment, ...appointment } = found;
    const business = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const canMove = customerCanMove(appointment, now);
    const { serviceId, startsAt, endsAt, priceMinor, currency } = appointment;
    const candidates = canMove
      ? await findCandidates(tx, { tenantId, serviceId, staffId: null })
      : [];
    const choices = await tx.staff.findMany({
      where: { tenantId, id: { in: candidates } },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    const free = freeUntil(appointment);
    const { name, slug, address, phone, contactEmail, accentColor, logoKey, coverKey } = business;
    const today = dateIn(business.timezone, now);
    return {
      ...{ state: stateOf(appointment, now), service: service.name, staff: personOf(staff) },
      ...{ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), priceMinor, currency },
      paidMinor: paidMinorOf(payment),
      policies: policySnapshotSchema.parse(appointment.policySnapshot),
      ...{ freeUntil: free.toISOString(), isFree: now <= free },
      ...{ canCancel: customerCanCancel(appointment, now), canMove },
      staffChoices: choices.map(personOf),
      business: {
        ...{ name, slug, address, phone, contactEmail, accentColor, logoKey, coverKey },
        ...{ timezone: business.timezone, today },
        lastDay: addDays(today, business.maxDaysAhead),
      },
    };
  });
}

const personOf = ({ id, name, photoKey }: Person): Person => ({ id, name, photoKey });

function stateOf({ status, startsAt, holdExpiresAt }: Appointment, now: Date): ManagedState {
  if (status === 'confirmed') return now < startsAt ? 'upcoming' : 'over';
  // The worker needs a moment until it says so, too.
  if (status === 'held') return holdExpiresAt && holdExpiresAt > now ? 'held' : 'expired';
  if (status === 'cancelled' || status === 'expired') return status;
  // Also for a no-show: that is between the business and its customer.
  return 'over';
}

/** Where it can move to, with the length that was booked. Moving checks it again. */
export async function findTimesToMove(
  db: Database,
  token: string,
  { staffId, from, to }: MoveAvailabilityInput,
  now: Date,
): Promise<AvailabilityResponse> {
  const { appointmentId: id, tenantId } = await findByToken(db, token);
  const { appointment, business, staffIds } = await db.withTenant(tenantId, async (tx) => {
    const found = await tx.appointment.findUnique({ where: { id } });
    if (!found) throw notFound();
    if (!customerCanMove(found, now)) throw notChangeable();
    return {
      appointment: found,
      business: await findBusiness(tx, tenantId),
      staffIds: await findCandidates(tx, { tenantId, serviceId: found.serviceId, staffId }),
    };
  });
  const query = { staffIds, service: lengthOf(appointment), now, except: id };
  const isCurrent = (startsAt: Date) =>
    staffId === appointment.staffId && startsAt.getTime() === appointment.startsAt.getTime();
  return findTimesOrNext(
    async (days) => {
      const staff = await db.withTenant(tenantId, (tx) =>
        findFree(tx, business, { ...query, ...days }),
      );
      return staff
        .flatMap(({ slots }) => slots.map(({ startsAt }) => startsAt))
        .filter((startsAt) => !isCurrent(startsAt));
    },
    { ...{ from, to, now }, getBusiness: () => Promise.resolve(business) },
  );
}

/** Safe to repeat. */
export async function cancelByToken(db: Database, token: string, now: Date): Promise<void> {
  const { appointmentId, tenantId } = await findByToken(db, token);
  await cancelAppointment(db, { tenantId, actor: 'customer', now }, appointmentId);
}

/** Safe to repeat. */
export async function moveByToken(
  db: Database,
  token: string,
  { startsAt, staffId }: MoveAppointmentInput,
  now: Date,
): Promise<void> {
  const { appointmentId, tenantId } = await findByToken(db, token);
  const context = { tenantId, actor: 'customer', now } as const;
  await rescheduleAppointment(db, context, appointmentId, {
    ...{ startsAt: new Date(startsAt), staffId },
  });
}
