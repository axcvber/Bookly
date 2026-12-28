import { isUniqueViolation, type Appointment, type Database, type TenantTx } from '@bookly/db';
import { findOutside, momentOf, timesOf } from '@bookly/scheduling';
import {
  addDays,
  dateIn,
  type AvailabilityResponse,
  type BookingChoicesResponse,
  type ManualBookingInput,
  type ManualMoveInput,
  type ManualTimesQuery,
} from '@bookly/shared';
import {
  expireStaleHolds,
  findOrCreateCustomer,
  insertAppointment,
  lengthOf,
  refusingOverlaps,
  slotTaken,
} from './appointment-parts.js';
import { changeStatus, notChangeable, readLocked } from './appointment-states.js';
import { cancelIn } from './appointments.js';
import {
  findBookableService,
  findBusiness,
  findFree,
  findWorkingTime,
  takesTime,
  type BookingBusiness,
} from './availability.js';
import { findTimesOrNext } from './booking-page.js';
import { DomainError } from './errors.js';
import { lockStaff, shareBusiness } from './lock.js';
import type { Actor } from './members.js';
import { planMoved } from './notifications.js';
import { findViewer, mayUse, type Viewer } from './viewer.js';

// What the people of a business do in the calendar. Owners and admins may change every
// appointment, people with the role staff only those with themselves.

export interface ManualContext extends Actor {
  now: Date;
}

const MINUTE = 60_000;

const actorOf = ({ userId }: Actor) => `user:${userId}` as const;
const appointmentNotFound = () =>
  new DomainError('APPOINTMENT_NOT_FOUND', 'This appointment does not exist.');

/**
 * Books at any time from now on, without the limits for customers. Outside the
 * working time it asks first, and another appointment is always in the way. Sending
 * the same request again returns the same appointment.
 */
export async function bookManually(
  db: Database,
  context: ManualContext & { /** BOOKING_LINK_SECRET */ linkSecret: string },
  input: ManualBookingInput,
): Promise<Appointment> {
  const run = () => refusingOverlaps(db, context.tenantId, (tx) => book(tx, context, input));
  try {
    return await run();
  } catch (error) {
    // The same key at the same moment. Now the first one is there.
    if (!isUniqueViolation(error)) throw error;
    return run();
  }
}

async function book(
  tx: TenantTx,
  context: ManualContext & { linkSecret: string },
  input: ManualBookingInput,
): Promise<Appointment> {
  const { tenantId, now, linkSecret } = context;
  const { serviceId, staffId, idempotencyKey, isOutsideAccepted } = input;
  await shareBusiness(tx, tenantId);
  const viewer = await findViewer(tx, context);
  assertMayBook(viewer, staffId);
  const business = await findBusiness(tx, tenantId);
  const startsAt = startOf(business, input);
  const repeated = await findRepeated(tx, tenantId, input, startsAt);
  if (repeated) return repeated;
  assertNotPast(business, startsAt, now);

  const service = await findBookableService(tx, serviceId);
  if (input.price.minor !== service.priceMinor || input.price.currency !== business.currency) {
    throw new DomainError('PRICE_CHANGED', 'The price has changed. Check it and book again.');
  }
  await assertOffers(tx, tenantId, { staffId, serviceId });
  await lockStaff(tx, [staffId]);
  // Perhaps this same request took it, a moment ago.
  const first = await findRepeated(tx, tenantId, input, startsAt);
  if (first) return first;

  const times = timesOf(startsAt, service);
  await makeRoom(tx, business, { staffId, times, now, isOutsideAccepted });
  const customerId = await findCustomer(tx, { tenantId, viewer }, input.customer);
  return insertAppointment(tx, {
    ...{ tenantId, now, linkSecret, idempotencyKey, actor: actorOf(context) },
    ...{ source: 'dashboard', status: 'confirmed' },
    ...{ business, service, staffId, customerId, times },
    asked: { status: 'confirmed', serviceId, staffId, startsAt: startsAt.toISOString() },
  });
}

function assertMayBook(viewer: Viewer, staffId: string) {
  if (!mayUse(viewer, staffId)) {
    throw new DomainError('ROLE_NOT_ALLOWED', 'You can only book appointments with yourself.');
  }
}

/** The moment on the clock of the business. */
function startOf(
  { timezone }: BookingBusiness,
  { date, startMin }: Pick<ManualMoveInput, 'date' | 'startMin'>,
): Date {
  const moment = momentOf(timezone, date, startMin);
  if (!moment) {
    throw new DomainError('TIME_DOES_NOT_EXIST', 'The clocks go forward and skip this time.');
  }
  return moment;
}

/** The current minute still counts, for someone who walks in. */
function assertNotPast({ timezone }: BookingBusiness, startsAt: Date, now: Date): void {
  if (dateIn(timezone, startsAt) < dateIn(timezone, now)) {
    throw new DomainError('DATE_IN_PAST', 'This date is already over.');
  }
  if (startsAt.getTime() <= now.getTime() - MINUTE) {
    throw new DomainError('TIME_IN_PAST', 'This time is already over.');
  }
}

/** The appointment that an earlier request with this key created. */
async function findRepeated(
  tx: TenantTx,
  tenantId: string,
  { idempotencyKey, serviceId, staffId, customer }: ManualBookingInput,
  startsAt: Date,
): Promise<Appointment | null> {
  const found = await tx.appointment.findUnique({
    where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } },
    include: { customer: true, events: { where: { type: 'created' } } },
  });
  if (!found) return null;
  const { customer: saved, events, ...appointment } = found;
  const asked = events[0]?.data as Record<string, unknown> | undefined;
  const isSameCustomer =
    'id' in customer
      ? saved.id === customer.id
      : customer.email
        ? saved.email === customer.email
        : saved.email === null && saved.name === customer.name;
  const isSame =
    isSameCustomer &&
    appointment.source === 'dashboard' &&
    asked?.['serviceId'] === serviceId &&
    asked['staffId'] === staffId &&
    asked['startsAt'] === startsAt.toISOString();
  if (isSame) return appointment;
  throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This key was used for another booking.');
}

/** Also people who cannot be booked online. */
async function assertOffers(
  tx: TenantTx,
  tenantId: string,
  { staffId, serviceId }: { staffId: string; serviceId: string },
): Promise<void> {
  const count = await tx.staff.count({
    where: { tenantId, id: staffId, active: true, services: { some: { serviceId } } },
  });
  if (count === 0) {
    throw new DomainError('STAFF_NOT_FOUND', 'This person does not offer this service.');
  }
}

interface Place {
  staffId: string;
  times: ReturnType<typeof timesOf>;
  now: Date;
  isOutsideAccepted: boolean;
  /** An appointment that is about to move. */
  except?: string;
}

/** Lock the person first. The constraint checks the same again. */
async function makeRoom(
  tx: TenantTx,
  { id: tenantId, timezone }: BookingBusiness,
  { staffId, times, now, isOutsideAccepted, except }: Place,
): Promise<void> {
  await expireStaleHolds(tx, { tenantId, staffId, ...times, now });
  const { blockedFrom, blockedTo } = times;
  const taken = await tx.appointment.count({
    where: {
      ...{ tenantId, staffId, ...(except && { id: { not: except } }) },
      ...{ ...takesTime(now), blockedFrom: { lt: blockedTo }, blockedTo: { gt: blockedFrom } },
    },
  });
  if (taken > 0) throw slotTaken();
  if (isOutsideAccepted) return;
  const days = {
    from: addDays(dateIn(timezone, blockedFrom), -1),
    to: addDays(dateIn(timezone, blockedTo), 1),
  };
  const workingTimeOf = await findWorkingTime(tx, { tenantId, timezone }, [staffId], days);
  const outside = findOutside({ ...workingTimeOf(staffId), appointments: [times] });
  if (outside.length > 0) {
    throw new DomainError('OUTSIDE_WORKING_TIME', 'This is outside the working time.');
  }
}

async function findCustomer(
  tx: TenantTx,
  { tenantId, viewer }: { tenantId: string; viewer: Viewer },
  customer: ManualBookingInput['customer'],
): Promise<string> {
  if (!('id' in customer)) return findOrCreateCustomer(tx, tenantId, customer);
  const found = await tx.customer.findFirst({
    where: {
      ...{ tenantId, id: customer.id, erasedAt: null },
      // The same people that they can find.
      ...(!viewer.isManager && {
        appointments: { some: { staffId: { in: viewer.own ? [viewer.own] : [] } } },
      }),
    },
    select: { id: true },
  });
  if (!found) throw new DomainError('CUSTOMER_NOT_FOUND', 'This customer does not exist.');
  return found.id;
}

/** Someone else's appointment does not exist for people with the role staff. */
async function findManaged(tx: TenantTx, context: Actor, id: string) {
  const viewer = await findViewer(tx, context);
  const found = await tx.appointment.findUnique({ where: { id } });
  if (!found || !mayUse(viewer, found.staffId)) throw appointmentNotFound();
  return { viewer, found };
}

/** With the length and price that were booked. Safe to repeat. */
export async function moveManually(
  db: Database,
  context: ManualContext,
  id: string,
  input: ManualMoveInput,
): Promise<Appointment> {
  const { tenantId, now } = context;
  const { staffId, isOutsideAccepted } = input;
  return refusingOverlaps(db, tenantId, async (tx) => {
    await shareBusiness(tx, tenantId);
    const { viewer, found } = await findManaged(tx, context, id);
    assertMayBook(viewer, staffId);
    const business = await findBusiness(tx, tenantId);
    await lockStaff(tx, [staffId]);
    const before = await readLocked(tx, id);
    // Someone gave it to another person before the locks.
    if (before.staffId !== found.staffId) throw notChangeable();
    if (before.status !== 'confirmed') throw notChangeable();
    const startsAt = startOf(business, input);
    if (staffId === before.staffId && startsAt.getTime() === before.startsAt.getTime()) {
      return before;
    }
    assertNotPast(business, startsAt, now);
    if (staffId !== before.staffId) await assertOffers(tx, tenantId, { ...before, staffId });
    const times = timesOf(startsAt, lengthOf(before));
    await makeRoom(tx, business, { staffId, times, now, except: id, isOutsideAccepted });
    const appointment = await tx.appointment.update({ where: { id }, data: { staffId, ...times } });
    const from = { staffId: before.staffId, startsAt: before.startsAt.toISOString() };
    const to = { staffId, startsAt: startsAt.toISOString() };
    await tx.appointmentEvent.create({
      data: {
        ...{ tenantId, appointmentId: id, type: 'rescheduled', actor: actorOf(context) },
        data: { from, to },
      },
    });
    await planMoved(tx, before, appointment, { actor: actorOf(context), now });
    return appointment;
  });
}

/** Always free for the customer. Safe to repeat. */
export async function cancelManually(
  db: Database,
  context: ManualContext,
  id: string,
): Promise<void> {
  const { tenantId, now } = context;
  await db.withTenant(tenantId, async (tx) => {
    await findManaged(tx, context, id);
    await cancelIn(tx, { tenantId, now, actor: actorOf(context) }, id);
  });
}

/** From the start on, because before that they can still come. Safe to repeat. */
export async function markNoShow(db: Database, context: ManualContext, id: string): Promise<void> {
  await db.withTenant(context.tenantId, async (tx) => {
    await findManaged(tx, context, id);
    const { startsAt } = await readLocked(tx, id);
    if (context.now < startsAt) throw notChangeable();
    await changeStatus(tx, id, 'no_show', { actor: actorOf(context), now: context.now });
  });
}

/**
 * For a mistake. While it is not over it needs its time again, which someone else can
 * have by now. Safe to repeat.
 */
export async function undoNoShow(db: Database, context: ManualContext, id: string): Promise<void> {
  const { tenantId, now } = context;
  await refusingOverlaps(db, tenantId, async (tx) => {
    await shareBusiness(tx, tenantId);
    const { found } = await findManaged(tx, context, id);
    await lockStaff(tx, [found.staffId]);
    const before = await readLocked(tx, id);
    if (before.status === 'confirmed' || before.status === 'completed') return;
    if (before.status !== 'no_show') throw notChangeable();
    const isOver = before.endsAt <= now;
    if (!isOver) await expireStaleHolds(tx, { ...before, now });
    const status = isOver ? 'completed' : 'confirmed';
    await changeStatus(tx, id, status, { actor: actorOf(context), now });
  });
}

/** How far to look for the next free day. */
const SEARCH_DAYS = 60;
const ANY_DAY = 100 * 366;

/** Free times in the working time of a person, without the limits for customers. */
export async function findManualTimes(
  db: Database,
  context: ManualContext,
  { serviceId, appointmentId, staffId, from, to }: ManualTimesQuery,
): Promise<AvailabilityResponse> {
  const { tenantId, now } = context;
  const { business, service } = await db.withTenant(tenantId, async (tx) => {
    assertMayBook(await findViewer(tx, context), staffId);
    if (appointmentId) {
      const { found } = await findManaged(tx, context, appointmentId);
      if (staffId !== found.staffId) await assertOffers(tx, tenantId, { ...found, staffId });
      return { business: await findBusiness(tx, tenantId), service: lengthOf(found) };
    }
    const bookable = await findBookableService(tx, serviceId ?? '');
    await assertOffers(tx, tenantId, { staffId, serviceId: bookable.id });
    return { business: await findBusiness(tx, tenantId), service: bookable };
  });
  const open = { ...business, minNoticeMin: 0, maxDaysAhead: ANY_DAY };
  const except = appointmentId && { except: appointmentId };
  return findTimesOrNext(
    async (days) => {
      const staff = await db.withTenant(tenantId, (tx) =>
        findFree(tx, open, { staffIds: [staffId], service, now, ...days, ...except }),
      );
      return staff.flatMap(({ slots }) => slots.map(({ startsAt }) => startsAt));
    },
    {
      ...{ from, to, now },
      getBusiness: () => Promise.resolve({ ...open, maxDaysAhead: SEARCH_DAYS }),
    },
  );
}

/** What can be booked by hand, and with whom. */
export async function listBookingChoices(
  db: Database,
  actor: Actor,
): Promise<BookingChoicesResponse> {
  const { tenantId } = actor;
  const inOrder = [{ position: 'asc' as const }, { id: 'asc' as const }];
  return db.withTenant(tenantId, async (tx) => {
    const viewer = await findViewer(tx, actor);
    const { currency } = await findBusiness(tx, tenantId);
    const everyone = await tx.staff.findMany({
      where: { tenantId, active: true },
      orderBy: inOrder,
      select: { id: true, name: true, services: { select: { serviceId: true } } },
    });
    const staff = everyone.filter(({ id }) => mayUse(viewer, id));
    const services = await tx.service.findMany({
      where: { tenantId, active: true },
      orderBy: inOrder,
    });
    return {
      currency,
      staff: staff.map(({ id, name }) => ({ id, name })),
      services: services
        .map(({ id, name, durationMin, priceMinor }) => ({
          ...{ id, name, durationMin, priceMinor },
          staffIds: staff
            .filter((person) => person.services.some(({ serviceId }) => serviceId === id))
            .map((person) => person.id),
        }))
        .filter(({ staffIds }) => staffIds.length > 0),
    };
  });
}
