import type {
  Appointment,
  Database,
  Invitation,
  MemberRole,
  NotificationType,
  TenantTx,
  TimeOff,
} from '@bookly/db';
import {
  DEMO_EMAIL_DOMAIN,
  policySnapshotSchema,
  type FailedNotificationsResponse,
  type PolicySnapshot,
} from '@bookly/shared';
import type { AppointmentActor } from './appointment-states.js';
import { fromDay, toDay } from './days.js';
import { DomainError } from './errors.js';
import { lockAppointment } from './lock.js';
import type { Actor } from './members.js';
import { paidMinorOf } from './paid.js';

// Emails about appointments, invitations and time off. The functions that start with `plan` run in the
// transaction of the change, so there is never one without the other. The worker then
// claims each email, sends it outside of any transaction and says how it went.

const MINUTE = 60_000;
/** After this, someone who claimed an email has crashed. */
const CLAIM_MINUTES = 5;
/**
 * How long to wait after each attempt that failed. All attempts are within 24 hours,
 * because Resend only knows for that long what it has already sent.
 */
const WAIT_MINUTES = [1, 5, 30, 120, 360];
const QUOTA_WAIT_MINUTES = 60;

interface Change {
  actor: AppointmentActor;
  now: Date;
}

/** People of the team know what they did themselves. */
const isByTeam = (actor: AppointmentActor) => actor.startsWith('user:');

type Row = Parameters<TenantTx['notification']['createMany']>[0] extends infer Args
  ? Args extends { data: infer Data }
    ? Data extends (infer One)[]
      ? One
      : never
    : never
  : never;

/** Booked, or paid for. */
export async function planBooked(
  tx: TenantTx,
  appointment: Appointment,
  { actor, now }: Change,
): Promise<void> {
  const team = isByTeam(actor) ? [] : await findTeam(tx, appointment);
  const add = adder(appointment, now);
  const rows = team.map((membershipId) => add('confirmation', membershipId));
  if (await hasEmail(tx, appointment)) {
    rows.push(add('confirmation', null), ...(await remindersFor(tx, appointment, now)));
  }
  await tx.notification.createMany({ data: rows, skipDuplicates: true });
}

/** For someone who has an email address only now. Safe to repeat. */
export async function planReminders(
  tx: TenantTx,
  { tenantId, customerId }: { tenantId: string; customerId: string },
  now: Date,
): Promise<void> {
  const upcoming = await tx.appointment.findMany({
    where: { tenantId, customerId, status: 'confirmed', startsAt: { gt: now } },
    orderBy: { id: 'asc' },
  });
  for (const appointment of upcoming) {
    const data = await remindersFor(tx, appointment, now);
    await tx.notification.createMany({ data, skipDuplicates: true });
  }
}

export async function planMoved(
  tx: TenantTx,
  before: Appointment,
  after: Appointment,
  { actor, now }: Change,
): Promise<void> {
  const add = adder(after, now);
  await drop(tx, after, { type: 'reminder' });
  // An email that waits will already say the new time.
  const waiting = await findWaiting(tx, after);
  const rows: Row[] = [];
  if (await hasEmail(tx, after)) {
    if (!waiting.has(null)) rows.push(add('rescheduled', null));
    rows.push(...(await remindersFor(tx, after, now)));
  }
  if (!isByTeam(actor)) {
    const team = await findTeam(tx, after);
    const previous = (await findTeam(tx, before)).filter((id) => !team.includes(id));
    rows.push(...team.filter((id) => !waiting.has(id)).map((id) => add('rescheduled', id)));
    // Who has not even heard of it has nothing to forget.
    rows.push(
      ...previous
        .filter((id) => waiting.get(id) !== 'confirmation')
        .map((id) => add('rescheduled', id)),
    );
    const unaware = previous.filter((id) => waiting.get(id) === 'confirmation');
    await drop(tx, after, { membershipId: { in: unaware } });
  }
  // The new email also replaces one that could not be sent.
  await tx.notification.updateMany({
    where: { ...of(after), status: 'failed' },
    data: { status: 'cancelled' },
  });
  await tx.notification.updateMany({
    where: { ...of(after), status: 'pending' },
    data: { startsAt: after.startsAt },
  });
  await tx.notification.createMany({ data: rows, skipDuplicates: true });
}

export async function planCancelled(
  tx: TenantTx,
  appointment: Appointment,
  { actor, now }: Change,
): Promise<void> {
  const waiting = await findWaiting(tx, appointment);
  await drop(tx, appointment);
  const add = adder(appointment, now);
  const team = isByTeam(actor) ? [] : await findTeam(tx, appointment);
  const rows = team
    // Who has not even heard of it has nothing to forget.
    .filter((id) => waiting.get(id) !== 'confirmation')
    .map((id) => add('cancelled', id));
  if (await hasEmail(tx, appointment)) rows.push(add('cancelled', null));
  await tx.notification.createMany({ data: rows });
}

export async function planInvitation(
  tx: TenantTx,
  { tenantId, id }: Invitation,
  now: Date,
): Promise<void> {
  await tx.notification.create({
    data: { tenantId, invitationId: id, type: 'invitation', sendAt: now },
  });
}

/** Tells everyone who can decide. */
export async function planTimeOffRequested(
  tx: TenantTx,
  { tenantId, id }: TimeOff,
  { userId, now }: Actor & { now: Date },
): Promise<void> {
  const managers = await tx.membership.findMany({
    where: { tenantId, role: { in: ['owner', 'admin'] }, userId: { not: userId } },
    select: { id: true },
  });
  await tx.notification.createMany({
    data: managers.map(({ id: membershipId }) => ({
      ...{ tenantId, timeOffId: id, type: 'time_off_requested' as const },
      ...{ membershipId, sendAt: now },
    })),
  });
}

/** Tells the person, unless they decided themselves. */
export async function planTimeOffDecided(
  tx: TenantTx,
  { tenantId, id, staffId, status }: TimeOff,
  { userId, now }: Actor & { now: Date },
): Promise<void> {
  await tx.notification.updateMany({
    where: { tenantId, timeOffId: id, status: { in: ['pending', 'failed'] } },
    data: { status: 'cancelled' },
  });
  const person = await tx.membership.findFirst({
    where: { tenantId, userId: { not: userId }, staff: { is: { id: staffId ?? '' } } },
  });
  if (!person) return;
  await tx.notification.create({
    data: {
      ...{ tenantId, timeOffId: id, membershipId: person.id, sendAt: now },
      type: status === 'approved' ? 'time_off_approved' : 'time_off_declined',
    },
  });
}

const of = ({ tenantId, id }: Appointment) => ({ tenantId, appointmentId: id });

const adder =
  (appointment: Appointment, now: Date) =>
  (type: NotificationType, membershipId: string | null): Row => ({
    ...of(appointment),
    ...{ type, membershipId, startsAt: appointment.startsAt, sendAt: now },
  });

async function remindersFor(tx: TenantTx, appointment: Appointment, now: Date): Promise<Row[]> {
  const { tenantId, startsAt } = appointment;
  const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  return tenant.reminderOffsetsMin
    .map((offsetMin) => ({
      ...{ ...of(appointment), type: 'reminder' as const, offsetMin, startsAt },
      sendAt: new Date(startsAt.getTime() - offsetMin * MINUTE),
    }))
    .filter(({ sendAt }) => sendAt > now);
}

async function hasEmail(tx: TenantTx, { tenantId, customerId }: Appointment): Promise<boolean> {
  const where = { tenantId, id: customerId, email: { not: null } };
  return (await tx.customer.count({ where })) > 0;
}

/** The person with the appointment, or every owner if that person has no login. */
async function findTeam(tx: TenantTx, { tenantId, staffId }: Appointment): Promise<string[]> {
  const staff = await tx.staff.findUnique({ where: { id: staffId } });
  if (staff?.membershipId) return [staff.membershipId];
  const owners = await tx.membership.findMany({
    where: { tenantId, role: 'owner' },
    select: { id: true },
  });
  return owners.map(({ id }) => id);
}

/** Emails that say the current state when they are sent, by recipient. */
async function findWaiting(tx: TenantTx, appointment: Appointment) {
  const rows = await tx.notification.findMany({
    where: {
      ...{ ...of(appointment), status: 'pending' },
      type: { in: ['confirmation', 'rescheduled'] },
    },
  });
  return new Map(rows.map(({ membershipId, type }) => [membershipId, type]));
}

/** What is being sent right now cannot be stopped any more. */
async function drop(
  tx: TenantTx,
  appointment: Appointment,
  which: { type?: NotificationType; membershipId?: { in: string[] } } = {},
): Promise<void> {
  await tx.notification.updateMany({
    where: { ...of(appointment), ...which, status: { in: ['pending', 'failed'] } },
    data: { status: 'cancelled' },
  });
}

export interface NotificationContext {
  tenantId: string;
  now: Date;
}

interface BusinessContent {
  name: string;
  slug: string;
  timezone: string;
  address: string | null;
  phone: string | null;
  contactEmail: string | null;
  accentColor: string | null;
  logoKey: string | null;
  /** Whether customers can book online. */
  isPublished: boolean;
}

export interface AppointmentContent {
  kind: 'appointment';
  type: 'confirmation' | 'reminder' | 'rescheduled' | 'cancelled';
  isForCustomer: boolean;
  appointmentId: string;
  /** How often it was moved or cancelled. Calendar programs keep the highest one. */
  version: number;
  startsAt: Date;
  endsAt: Date;
  priceMinor: number;
  /** The part of it that was paid online. */
  paidMinor: number;
  currency: string;
  service: string;
  staff: string;
  policies: PolicySnapshot;
  /** Only for the team. Customers can book with the email of someone else. */
  customer: { name: string; phone: string | null; email: string | null } | null;
}

export interface InvitationContent {
  kind: 'invitation';
  invitationId: string;
  role: MemberRole;
}

/** Without the reason: it can say something about someone's health. */
export interface TimeOffContent {
  kind: 'time_off';
  type: 'time_off_requested' | 'time_off_approved' | 'time_off_declined';
  staff: string;
  startsOn: string;
  endsOn: string;
  startMin: number | null;
  endMin: number | null;
}

/** Everything for the text, as it is right now. */
export interface ClaimedNotification {
  id: string;
  /** Which attempt this is. Finishing needs it. */
  attempt: number;
  to: string;
  business: BusinessContent;
  content: AppointmentContent | InvitationContent | TimeOffContent;
}

const everything = {
  membership: true,
  tenant: true,
  appointment: {
    include: {
      ...{ service: true, staff: true, customer: true, payment: true },
      events: { where: { type: { in: ['rescheduled', 'cancelled'] } }, select: { id: true } },
    },
  },
  invitation: true,
  timeOff: { include: { staff: true } },
};
const load = (tx: TenantTx, id: string) =>
  tx.notification.findUniqueOrThrow({ where: { id }, include: everything });
type Loaded = Awaited<ReturnType<typeof load>>;

/** Who gets it and what is in it, or null if it is not needed any more. */
function describe(row: Loaded, now: Date) {
  const { type, membership, appointment, invitation, timeOff } = row;
  switch (type) {
    case 'confirmation':
    case 'reminder':
    case 'rescheduled':
    case 'cancelled': {
      if (!appointment) return null;
      const { service, staff, customer, events, startsAt, endsAt, status } = appointment;
      const isNeeded =
        type === 'cancelled'
          ? status === 'cancelled'
          : status === 'confirmed' &&
            startsAt > now &&
            (type !== 'reminder' || startsAt.getTime() === row.startsAt?.getTime());
      if (!isNeeded) return null;
      const { priceMinor, currency, policySnapshot } = appointment;
      const content: AppointmentContent = {
        ...{ kind: 'appointment', type, isForCustomer: !membership, version: events.length },
        ...{ appointmentId: appointment.id, startsAt, endsAt, priceMinor, currency },
        ...{ service: service.name, staff: staff.name },
        paidMinor: paidMinorOf(appointment.payment),
        policies: policySnapshotSchema.parse(policySnapshot),
        customer: membership
          ? { name: customer.name, phone: customer.phone, email: customer.email }
          : null,
      };
      return { to: membership ? membership.email : customer.email, content };
    }
    case 'invitation': {
      if (!invitation || invitation.acceptedAt || invitation.expiresAt <= now) return null;
      const { id: invitationId, role, email } = invitation;
      const content: InvitationContent = { kind: 'invitation', invitationId, role };
      return { to: email, content };
    }
    case 'time_off_requested':
    case 'time_off_approved':
    case 'time_off_declined': {
      const expected = { time_off_requested: 'pending', time_off_approved: 'approved' } as const;
      const status = type === 'time_off_declined' ? 'declined' : expected[type];
      if (!timeOff?.staff || !membership || timeOff.status !== status) return null;
      const { staff, startsOn, endsOn, startMin, endMin } = timeOff;
      const content: TimeOffContent = {
        ...{ kind: 'time_off', type, staff: staff.name, startMin, endMin },
        ...{ startsOn: fromDay(startsOn), endsOn: fromDay(endsOn) },
      };
      return { to: membership.email, content };
    }
  }
}

/**
 * Takes one email, so that nobody else sends it. Null if someone else has it, or if it
 * is not needed any more.
 */
export async function claimNotification(
  db: Database,
  { tenantId, now }: NotificationContext,
  id: string,
): Promise<ClaimedNotification | null> {
  return db.withTenant(tenantId, async (tx) => {
    const known = await tx.notification.findUnique({ where: { id } });
    if (!known) return null;
    // Before the email, in the same order as a change of the appointment.
    if (known.appointmentId) await lockAppointment(tx, known.appointmentId);
    const locked = await tx.$queryRaw<unknown[]>`
      select id from app.notifications
      where id = ${id}::uuid and status in ('pending', 'sending')
        and send_at <= ${now.toISOString()}::timestamptz
      for update skip locked`;
    if (locked.length === 0) return null;

    const row = await load(tx, id);
    const found = describe(row, now);
    // The addresses of demos do not exist.
    if (!found?.to || found.to.endsWith(`@${DEMO_EMAIL_DOMAIN}`)) {
      await tx.notification.update({ where: { id }, data: { status: 'cancelled' } });
      return null;
    }
    const { attempts } = await tx.notification.update({
      where: { id },
      data: {
        ...{ status: 'sending', attempts: { increment: 1 } },
        sendAt: new Date(now.getTime() + CLAIM_MINUTES * MINUTE),
      },
    });
    const { name, slug, timezone, address, phone, contactEmail, accentColor, logoKey } = row.tenant;
    return {
      ...{ id, attempt: attempts, to: found.to, content: found.content },
      business: {
        ...{ name, slug, timezone, address, phone, contactEmail, accentColor, logoKey },
        isPublished: row.tenant.publishedAt !== null,
      },
    };
  });
}

/** Codes are our own or fixed names, never a text from outside. */
export type SendResult =
  | { outcome: 'sent' }
  /** Perhaps it works later. */
  | { outcome: 'retry'; code: string }
  /** Nothing can be sent for now. Does not count as an attempt. */
  | { outcome: 'quota'; code: string }
  /** It never will. */
  | { outcome: 'refused'; code: string };

export const ADDRESS_REFUSED = 'ADDRESS_REFUSED';

export async function finishNotification(
  db: Database,
  { tenantId, now }: NotificationContext,
  { id, attempt }: Pick<ClaimedNotification, 'id' | 'attempt'>,
  result: SendResult,
): Promise<void> {
  // Not if someone else took over in the meantime.
  const where = { id, tenantId, status: 'sending' as const, attempts: attempt };
  await db.withTenant(tenantId, async (tx) => {
    if (result.outcome === 'sent') {
      const data = { status: 'sent' as const, sentAt: now, errorCode: null };
      await tx.notification.updateMany({ where, data });
      return;
    }
    const row = await tx.notification.findFirst({
      where,
      include: { appointment: true, invitation: true },
    });
    if (!row) return;
    const isQuota = result.outcome === 'quota';
    const wait = isQuota ? QUOTA_WAIT_MINUTES : WAIT_MINUTES[attempt - 1];
    const next = wait === undefined ? null : new Date(now.getTime() + wait * MINUTE);
    // Rather tell the business now than when it is too late.
    const useless = row.invitation?.expiresAt ?? row.appointment?.startsAt;
    const isTooLate = next && row.type !== 'cancelled' && useless && next >= useless;
    const isOver = result.outcome === 'refused' || !next || isTooLate;
    await tx.notification.updateMany({
      where,
      data: {
        errorCode: result.outcome === 'refused' ? ADDRESS_REFUSED : result.code,
        ...(isOver
          ? { status: 'failed' }
          : { status: 'pending', sendAt: next, ...(isQuota && { attempts: attempt - 1 }) }),
      },
    });
  });
}

const MAX_LISTED = 50;

/** Only what someone can still do something about. */
export async function listFailedNotifications(
  db: Database,
  { tenantId, now }: NotificationContext,
): Promise<FailedNotificationsResponse> {
  const rows = await db.withTenant(tenantId, (tx) =>
    tx.notification.findMany({
      where: {
        ...{ tenantId, status: 'failed' },
        OR: [
          { appointment: { startsAt: { gt: now } } },
          { invitation: { acceptedAt: null, expiresAt: { gt: now } } },
          // To the day is enough: at worst it stays a few hours too long.
          { timeOff: { endsOn: { gte: toDay(now.toISOString().slice(0, 10)) } } },
        ],
      },
      include: everything,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_LISTED,
    }),
  );
  return {
    notifications: rows.flatMap((row): FailedNotificationsResponse['notifications'] => {
      const { id, type, membership, appointment, invitation, timeOff } = row;
      const common = { id, type, isAddressRefused: row.errorCode === ADDRESS_REFUSED };
      if (invitation) {
        const recipient = { kind: 'team' as const, email: invitation.email };
        return [{ ...common, recipient, about: { kind: 'invitation' as const } }];
      }
      if (timeOff?.staff && membership) {
        const { startsOn, endsOn, staff } = timeOff;
        const about = {
          ...{ kind: 'time_off' as const, staff: staff.name },
          ...{ startsOn: fromDay(startsOn), endsOn: fromDay(endsOn) },
        };
        return [
          { ...common, recipient: { kind: 'team' as const, email: membership.email }, about },
        ];
      }
      if (!appointment) return [];
      const { service, staff, customer, startsAt } = appointment;
      const recipient = membership
        ? { kind: 'team' as const, email: membership.email }
        : { kind: 'customer' as const, name: customer.name, phone: customer.phone };
      const about = {
        ...{ kind: 'appointment' as const, service: service.name, staff: staff.name },
        startsAt: startsAt.toISOString(),
      };
      return [{ ...common, recipient, about }];
    }),
  };
}

/** Safe to repeat. */
export const retryNotification = (db: Database, context: NotificationContext, id: string) =>
  changeFailed(db, context, id, { status: 'pending', attempts: 0, sendAt: context.now });

/** Safe to repeat. */
export const dismissNotification = (db: Database, context: NotificationContext, id: string) =>
  changeFailed(db, context, id, { status: 'dismissed' });

async function changeFailed(
  db: Database,
  { tenantId }: NotificationContext,
  id: string,
  data: { status: 'pending'; attempts: number; sendAt: Date } | { status: 'dismissed' },
): Promise<void> {
  await db.withTenant(tenantId, async (tx) => {
    if (!(await tx.notification.findUnique({ where: { id } }))) {
      throw new DomainError('NOTIFICATION_NOT_FOUND', 'This email does not exist.');
    }
    await tx.notification.updateMany({ where: { id, tenantId, status: 'failed' }, data });
  });
}
