import { afterAll, describe, expect, it } from 'vitest';
import {
  acceptInvitation,
  addTimeOff,
  bookManually,
  cancelAppointment,
  cancelInvitation,
  cancelManually,
  claimNotification,
  confirmAppointment,
  decideTimeOff,
  dismissNotification,
  finishNotification,
  inviteMember,
  listFailedNotifications,
  markNoShow,
  moveManually,
  removeTimeOff,
  rescheduleAppointment,
  retryNotification,
  setReminders,
  settleAppointment,
  undoNoShow,
  updateTimeOff,
  type AppointmentContent,
  type ClaimedNotification,
  type SendResult,
} from '../src/index.js';
import {
  at,
  cleanUp,
  DAY,
  database,
  db,
  linkSecret,
  minutesLater,
  newSalon,
  now,
} from './salon.js';

afterAll(cleanUp);

type Salon = Awaited<ReturnType<typeof newSalon>>;
type Row = Awaited<ReturnType<typeof rowsOf>>[number];

const HOUR = 60;
const customer = 'customer' as const;
const soon = minutesLater(now, 1);

const rowsOf = ({ tenantId }: Salon, appointmentId: string) =>
  db.withTenant(tenantId, (tx) =>
    tx.notification.findMany({ where: { appointmentId }, orderBy: { createdAt: 'asc' } }),
  );

/** What waits, such as "reminder to customer", in alphabetical order. */
async function waiting(salon: Salon, id: string, names: Record<string, string> = {}) {
  const rows = await rowsOf(salon, id);
  return rows
    .filter(({ status }) => status === 'pending')
    .map(
      ({ type, membershipId }) =>
        `${type} to ${membershipId ? (names[membershipId] ?? 'owner') : 'customer'}`,
    )
    .sort();
}

/** Sends everything that is due, like the worker, but only of this salon. */
async function send(salon: Salon, when: Date, result: SendResult = { outcome: 'sent' }) {
  const context = { tenantId: salon.tenantId, now: when };
  const ids = await db.withTenant(salon.tenantId, (tx) =>
    tx.notification.findMany({
      where: { status: { in: ['pending', 'sending'] }, sendAt: { lte: when } },
    }),
  );
  const claimed = [];
  for (const { id } of ids) {
    const email = await claimNotification(db, context, id);
    if (!email) continue;
    claimed.push(email);
    await finishNotification(db, context, email, result);
  }
  return claimed;
}

const reminded = (sent: ClaimedNotification[]) =>
  sent.filter(({ content }) => content.kind === 'appointment' && content.type === 'reminder');

const cancel = (salon: Salon, id: string, when = now) =>
  cancelAppointment(db, { tenantId: salon.tenantId, actor: customer, now: when }, id);
const move = (salon: Salon, id: string, time: string, staffId?: string, when = now) =>
  rescheduleAppointment(db, { tenantId: salon.tenantId, actor: customer, now: when }, id, {
    startsAt: at(time),
    ...(staffId && { staffId }),
  });

/** Gives the person at this index a login. */
async function withLogin(salon: Salon, index: number) {
  return (await login(salon, index)).id;
}

async function login(salon: Salon, index: number, role: 'staff' | 'admin' = 'staff') {
  const { tenantId, staffIds } = salon;
  const userId = await database.createUser();
  return db.withTenant(tenantId, async (tx) => {
    const data = { tenantId, userId, email: `${userId}@bookly.test`, role } as const;
    const { id } = await tx.membership.create({ data });
    await tx.staff.update({ where: { id: staffIds[index] ?? '' }, data: { membershipId: id } });
    return { id, email: data.email, actor: { tenantId, userId, now } };
  });
}

describe('booking', () => {
  it('plans a confirmation, a reminder and an email to the owners', async () => {
    const salon = await newSalon();
    const { id, startsAt } = await salon.book();
    expect(await waiting(salon, id)).toEqual([
      ...['confirmation to customer', 'confirmation to owner', 'reminder to customer'],
    ]);
    const reminder = (await rowsOf(salon, id)).find(({ type }) => type === 'reminder');
    expect(reminder?.sendAt).toEqual(minutesLater(startsAt, -24 * HOUR));
  });

  it('writes to the person with the appointment instead, if they have a login', async () => {
    const salon = await newSalon({ staff: 2 });
    const maren = await withLogin(salon, 0);
    const { id } = await salon.book();
    expect(await waiting(salon, id, { [maren]: 'maren' })).toContain('confirmation to maren');
    expect(await waiting(salon, id, { [maren]: 'maren' })).not.toContain('confirmation to owner');
  });

  it('by hand only writes to the customer, if there is an email', async () => {
    const salon = await newSalon();
    const book = (startMin: number, email: string | null) =>
      bookManually(
        db,
        { ...salon.actor, now, linkSecret },
        {
          ...{ serviceId: salon.serviceId, staffId: salon.staffId, date: DAY, startMin },
          ...{ customer: { name: 'Freja', email, phone: null }, isOutsideAccepted: false },
          price: { minor: 8500, currency: 'EUR' },
          idempotencyKey: crypto.randomUUID(),
        },
      );
    const { id } = await book(540, 'freja@bookly.test');
    expect(await waiting(salon, id)).toEqual(['confirmation to customer', 'reminder to customer']);
    const without = await book(600, null);
    expect(await rowsOf(salon, without.id)).toEqual([]);
  });

  it('that is held writes nothing until it is paid, and nothing if it runs out', async () => {
    const salon = await newSalon();
    const held = await salon.book({}, { status: 'held' });
    expect(await rowsOf(salon, held.id)).toEqual([]);
    await confirmAppointment(db, { tenantId: salon.tenantId, now }, held.id);
    expect(await waiting(salon, held.id)).toHaveLength(3);

    const lost = await salon.book({ startsAt: at('10:00').toISOString() }, { status: 'held' });
    const later = minutesLater(now, 20);
    await settleAppointment(db, { tenantId: salon.tenantId, now: later }, lost.id);
    expect(await rowsOf(salon, lost.id)).toEqual([]);
  });

  it('leaves out reminders whose time has passed', async () => {
    const salon = await newSalon();
    await setReminders(db, salon.actor, { offsetsMin: [2 * HOUR, 48 * HOUR, 24 * HOUR] });
    const { id } = await salon.book({}, { now: minutesLater(at('09:00'), -24 * HOUR) });
    const reminders = (await rowsOf(salon, id)).filter(({ type }) => type === 'reminder');
    expect(reminders.map(({ offsetMin }) => offsetMin)).toEqual([2 * HOUR]);
  });

  it('that fails leaves nothing behind', async () => {
    const salon = await newSalon();
    await salon.book();
    await expect(salon.book()).rejects.toMatchObject({ code: 'SLOT_TAKEN' });
    const all = await db.withTenant(salon.tenantId, (tx) => tx.notification.count());
    expect(all).toBe(3);
  });
});

describe('moving', () => {
  const reminders = (rows: Row[]) =>
    rows.filter(({ type, status }) => type === 'reminder' && status === 'pending');

  it('sends exactly one reminder, at the new time', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await send(salon, soon);
    const later = minutesLater(now, 5);
    await move(salon, id, '11:00', undefined, later);
    expect(await waiting(salon, id)).toEqual([
      ...['reminder to customer', 'rescheduled to customer', 'rescheduled to owner'],
    ]);
    await send(salon, minutesLater(now, 6));

    expect(await send(salon, minutesLater(at('09:00'), -24 * HOUR))).toEqual([]);
    const sent = await send(salon, minutesLater(at('11:00'), -24 * HOUR));
    expect(sent).toMatchObject([{ content: { type: 'reminder', startsAt: at('11:00') } }]);
    expect(await send(salon, minutesLater(at('11:00'), -1))).toEqual([]);
  });

  it('there and back still sends one', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await move(salon, id, '11:00');
    await move(salon, id, '09:00');
    expect(reminders(await rowsOf(salon, id))).toHaveLength(1);
    const sent = await send(salon, minutesLater(at('09:00'), -24 * HOUR));
    expect(reminded(sent)).toHaveLength(1);
  });

  it('while the old reminder is being sent does not send that one again', async () => {
    const salon = await newSalon({ policies: { freeCancellationMin: 0 } });
    const { id } = await salon.book();
    await send(salon, soon);
    const [old] = reminders(await rowsOf(salon, id));
    const dayBefore = minutesLater(at('09:00'), -24 * HOUR);
    const context = { tenantId: salon.tenantId, now: dayBefore };
    const email = await claimNotification(db, context, old?.id ?? '');
    expect(email).not.toBeNull();
    await move(salon, id, '11:00', undefined, dayBefore);
    // It did not arrive, and now it is about the wrong time.
    await finishNotification(db, context, email!, { outcome: 'retry', code: 'TIMEOUT' });
    const sent = await send(salon, minutesLater(at('11:00'), -24 * HOUR));
    expect(reminded(sent)).toMatchObject([{ content: { startsAt: at('11:00') } }]);
  });

  it('before the confirmation was sent changes it, instead of sending a second email', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await move(salon, id, '11:00');
    expect(await waiting(salon, id)).toEqual([
      ...['confirmation to customer', 'confirmation to owner', 'reminder to customer'],
    ]);
    expect(await send(salon, soon)).toMatchObject([
      { content: { type: 'confirmation', startsAt: at('11:00') } },
      { content: { type: 'confirmation', startsAt: at('11:00') } },
    ]);
  });

  it('to someone else tells both, unless the first one never heard of it', async () => {
    const salon = await newSalon({ staff: 2 });
    const names = {
      [await withLogin(salon, 0)]: 'maren',
      [await withLogin(salon, 1)]: 'soren',
    };
    const [, soren] = salon.staffIds;
    const known = await salon.book();
    await send(salon, soon);
    await move(salon, known.id, '09:00', soren);
    expect(await waiting(salon, known.id, names)).toEqual([
      ...['reminder to customer', 'rescheduled to customer'],
      ...['rescheduled to maren', 'rescheduled to soren'],
    ]);
    const unknown = await salon.book({ startsAt: at('10:00').toISOString() });
    await move(salon, unknown.id, '10:00', soren);
    expect(await waiting(salon, unknown.id, names)).toEqual([
      ...['confirmation to customer', 'reminder to customer', 'rescheduled to soren'],
    ]);
  });

  it('by the team only tells the customer', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await send(salon, soon);
    await moveManually(db, { ...salon.actor, now }, id, {
      ...{ staffId: salon.staffId, date: DAY, startMin: 660, isOutsideAccepted: false },
    });
    expect(await waiting(salon, id)).toEqual(['reminder to customer', 'rescheduled to customer']);
  });

  it.each([
    ['forward', '2098-03-30'],
    ['back', '2098-10-26'],
  ])('keeps 24 hours when the clocks go %s', async (_, date) => {
    const salon = await newSalon({ timezone: 'Europe/Copenhagen' });
    const booked = minutesLater(at('09:00', date), -7 * 24 * HOUR);
    const { id, startsAt } = await salon.book(
      { startsAt: at('09:00', date).toISOString() },
      { now: booked },
    );
    const [reminder] = reminders(await rowsOf(salon, id));
    expect(startsAt.getTime() - (reminder?.sendAt.getTime() ?? 0)).toBe(24 * HOUR * 60_000);
  });
});

describe('cancelling', () => {
  it('drops the reminder and tells both sides', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await send(salon, soon);
    await cancel(salon, id);
    await cancel(salon, id);
    expect(await waiting(salon, id)).toEqual(['cancelled to customer', 'cancelled to owner']);
  });

  it('before anyone heard of it only tells the customer', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await cancel(salon, id);
    expect(await waiting(salon, id)).toEqual(['cancelled to customer']);
  });

  it('by the team only tells the customer', async () => {
    const salon = await newSalon();
    const { id } = await salon.book();
    await send(salon, soon);
    await cancelManually(db, { ...salon.actor, now }, id);
    expect(await waiting(salon, id)).toEqual(['cancelled to customer']);
  });
});

it('a no-show and taking it back send nothing', async () => {
  const salon = await newSalon();
  const { id, startsAt } = await salon.book();
  await send(salon, minutesLater(startsAt, -HOUR));
  const during = { ...salon.actor, now: minutesLater(startsAt, 10) };
  await markNoShow(db, during, id);
  await undoNoShow(db, during, id);
  expect(await waiting(salon, id)).toEqual([]);
});

describe('sending', () => {
  /** A salon where only the confirmation to the customer waits. */
  async function withEmail() {
    const salon = await newSalon();
    const { id } = await salon.book();
    const find = async () =>
      (await rowsOf(salon, id)).find(
        ({ type, membershipId }) => type === 'confirmation' && !membershipId,
      );
    const notificationId = (await find())?.id ?? '';
    const claim = (when = now) =>
      claimNotification(db, { tenantId: salon.tenantId, now: when }, notificationId);
    const finish = (when: Date, attempt: number, result: SendResult) =>
      finishNotification(
        db,
        { tenantId: salon.tenantId, now: when },
        { id: notificationId, attempt },
        result,
      );
    return { salon, id, notificationId, find, claim, finish };
  }

  it('gives an email to one worker only', async () => {
    const { claim } = await withEmail();
    const claims = await Promise.all(Array.from({ length: 8 }, () => claim()));
    expect(claims.filter((email) => email !== null)).toHaveLength(1);
  });

  it('gives it to someone else after a crash, and ignores the first one then', async () => {
    const { claim, finish, find } = await withEmail();
    expect(await claim()).toMatchObject({ attempt: 1 });
    expect(await claim(minutesLater(now, 4))).toBeNull();
    const later = minutesLater(now, 5);
    expect(await claim(later)).toMatchObject({ attempt: 2 });
    await finish(later, 1, { outcome: 'refused', code: 'x' });
    expect(await find()).toMatchObject({ status: 'sending' });
    await finish(later, 2, { outcome: 'sent' });
    expect(await find()).toMatchObject({ status: 'sent', sentAt: later });
    expect(await claim(minutesLater(now, 60))).toBeNull();
  });

  it('waits longer after each failure, and then gives up', async () => {
    const { claim, finish, find } = await withEmail();
    let when = now;
    for (const [index, minutes] of [1, 5, 30, 120, 360].entries()) {
      expect(await claim(when)).toMatchObject({ attempt: index + 1 });
      await finish(when, index + 1, { outcome: 'retry', code: 'TIMEOUT' });
      expect(await claim(minutesLater(when, minutes - 1))).toBeNull();
      when = minutesLater(when, minutes);
    }
    expect(await claim(when)).toMatchObject({ attempt: 6 });
    await finish(when, 6, { outcome: 'retry', code: 'TIMEOUT' });
    expect(await find()).toMatchObject({ status: 'failed', errorCode: 'TIMEOUT' });
  });

  it('waits an hour when the quota is used up, without losing an attempt', async () => {
    const { claim, finish, find } = await withEmail();
    await claim();
    await finish(now, 1, { outcome: 'quota', code: 'daily_quota_exceeded' });
    expect(await find()).toMatchObject({ status: 'pending', attempts: 0 });
    expect(await claim(minutesLater(now, 59))).toBeNull();
    expect(await claim(minutesLater(now, 60))).toMatchObject({ attempt: 1 });
  });

  it('gives up early when the next attempt would be after the start', async () => {
    const { claim, finish, find } = await withEmail();
    const late = minutesLater(at('09:00'), -1);
    await claim(late);
    await finish(late, 1, { outcome: 'retry', code: 'TIMEOUT' });
    expect(await find()).toMatchObject({ status: 'failed' });
  });

  it('sends nothing for what has started, or to an address that is gone', async () => {
    const started = await withEmail();
    expect(await started.claim(at('09:00'))).toBeNull();
    expect(await started.find()).toMatchObject({ status: 'cancelled' });

    const { salon, claim, find } = await withEmail();
    await db.withTenant(salon.tenantId, (tx) => tx.customer.updateMany({ data: { email: null } }));
    expect(await claim()).toBeNull();
    expect(await find()).toMatchObject({ status: 'cancelled' });
  });

  it('sends nothing to the addresses of demos', async () => {
    const salon = await newSalon();
    const guest = { name: 'Freja', email: 'freja@demo.example', phone: null };
    await salon.book({ customer: guest });
    expect(await send(salon, soon)).toMatchObject([{ content: { isForCustomer: false } }]);
  });

  it('names the customer only to the team', async () => {
    const salon = await newSalon();
    await salon.book();
    const emails = await send(salon, soon);
    const contents = emails.map(({ content }) => content as AppointmentContent);
    expect(contents.find(({ isForCustomer }) => isForCustomer)?.customer).toBeNull();
    expect(contents.find(({ isForCustomer }) => !isForCustomer)?.customer?.name).toBe('Freja');
  });

  it('lists what failed until someone tries again, dismisses it or it is over', async () => {
    const { salon, id, notificationId, claim, finish } = await withEmail();
    const context = { tenantId: salon.tenantId, now };
    const list = async (when = now) =>
      (await listFailedNotifications(db, { ...context, now: when })).notifications;
    const fail = async () => {
      const email = await claim();
      await finish(now, email?.attempt ?? 0, { outcome: 'refused', code: 'validation_error' });
    };
    expect(await list()).toEqual([]);
    await fail();
    expect(await list()).toEqual([
      {
        ...{ id: notificationId, type: 'confirmation' },
        about: {
          ...{ kind: 'appointment', service: 'Haircut', staff: 'Maren' },
          startsAt: at('09:00').toISOString(),
        },
        recipient: { kind: 'customer', name: 'Freja', phone: null },
        isAddressRefused: true,
      },
    ]);
    expect(await list(at('09:00'))).toEqual([]);

    await retryNotification(db, context, notificationId);
    expect(await list()).toEqual([]);
    await fail();
    expect(await list()).toHaveLength(1);
    await dismissNotification(db, context, notificationId);
    await retryNotification(db, context, notificationId);
    expect(await list()).toEqual([]);
    expect(await claim()).toBeNull();

    // A new email about the same appointment replaces one that failed.
    const second = await withEmail();
    const email = await second.claim();
    await second.finish(now, email?.attempt ?? 0, { outcome: 'refused', code: 'x' });
    await cancel(second.salon, second.id);
    const other = { tenantId: second.salon.tenantId, now };
    expect((await listFailedNotifications(db, other)).notifications).toEqual([]);
    expect(id).not.toBe(second.id);
  });

  it('cannot reach another business', async () => {
    const { notificationId } = await withEmail();
    const other = await newSalon();
    const context = { tenantId: other.tenantId, now };
    expect(await claimNotification(db, context, notificationId)).toBeNull();
    for (const change of [retryNotification, dismissNotification]) {
      await expect(change(db, context, notificationId)).rejects.toMatchObject({
        code: 'NOTIFICATION_NOT_FOUND',
      });
    }
  });
});

describe('an invitation', () => {
  const invite = (salon: Salon, email = 'new@bookly.test') =>
    inviteMember(db, { ...salon.actor, now, linkSecret }, { email, role: 'staff' });

  it('is sent to the address that is invited', async () => {
    const salon = await newSalon();
    const { id } = await invite(salon);
    const content = { kind: 'invitation', invitationId: id, role: 'staff' };
    expect(await send(salon, now)).toMatchObject([{ to: 'new@bookly.test', content }]);
  });

  it('is not sent after it was replaced, cancelled, used or has expired', async () => {
    const salon = await newSalon();
    await invite(salon);
    const second = await invite(salon);
    expect(await send(salon, now)).toMatchObject([{ content: { invitationId: second.id } }]);

    const cancelled = await invite(salon);
    await cancelInvitation(db, salon.actor, cancelled.id);
    expect(await send(salon, now)).toEqual([]);

    await invite(salon);
    expect(await send(salon, minutesLater(now, 7 * 24 * HOUR))).toEqual([]);

    const { token } = await invite(salon);
    const user = { id: await database.createUser(), email: 'new@bookly.test' };
    await acceptInvitation(db, { user, token, now });
    expect(await send(salon, now)).toEqual([]);
  });

  it('that failed is listed until it expires', async () => {
    const salon = await newSalon();
    await invite(salon);
    await send(salon, now, { outcome: 'refused', code: 'x' });
    const list = async (when: Date) =>
      (await listFailedNotifications(db, { tenantId: salon.tenantId, now: when })).notifications;
    expect(await list(now)).toMatchObject([
      {
        ...{ type: 'invitation', about: { kind: 'invitation' } },
        recipient: { kind: 'team', email: 'new@bookly.test' },
      },
    ]);
    expect(await list(minutesLater(now, 7 * 24 * HOUR))).toEqual([]);
  });
});

describe('time off', () => {
  const days = { startsOn: DAY, endsOn: DAY, startMin: null, endMin: null, reason: 'Surgery' };
  const boss = (salon: Salon) => ({ ...salon.actor, now });

  /** A salon where Maren asked for time off. An admin is there, too. */
  async function withRequest() {
    const salon = await newSalon({ staff: 2 });
    const maren = await login(salon, 0);
    const admin = await login(salon, 1, 'admin');
    const { id } = await addTimeOff(db, maren.actor, salon.staffId, days);
    return { salon, maren, admin, id };
  }

  it('that someone asks for goes to every owner and admin, without the reason', async () => {
    const { salon, admin } = await withRequest();
    const sent = await send(salon, now);
    expect(sent.map(({ to }) => to).sort()).toEqual([admin.email, 'owner@bookly.test'].sort());
    expect(sent[0]?.content).toEqual({
      ...{ kind: 'time_off', type: 'time_off_requested', staff: 'Maren' },
      ...{ startsOn: DAY, endsOn: DAY, startMin: null, endMin: null },
    });
    expect(JSON.stringify(sent)).not.toContain('Surgery');
  });

  it.each(['approved', 'declined'] as const)('tells the person that it was %s', async (status) => {
    const { salon, maren, id } = await withRequest();
    await send(salon, now);
    await decideTimeOff(db, boss(salon), id, status);
    await decideTimeOff(db, boss(salon), id, status);
    expect(await send(salon, now)).toMatchObject([
      { to: maren.email, content: { type: `time_off_${status}` } },
    ]);
  });

  it('that is changed by an owner counts as approved', async () => {
    const { salon, maren, id } = await withRequest();
    const target = { staffId: salon.staffId, timeOffId: id };
    await updateTimeOff(db, boss(salon), target, { ...days, endsOn: '2098-06-11' });
    // Nobody has to decide any more.
    expect(await send(salon, now)).toMatchObject([
      { to: maren.email, content: { type: 'time_off_approved', endsOn: '2098-06-11' } },
    ]);
    await updateTimeOff(db, boss(salon), target, days);
    expect(await send(salon, now)).toEqual([]);
  });

  it('that is taken back before the email went out sends nothing', async () => {
    const { salon, maren, id } = await withRequest();
    await removeTimeOff(db, maren.actor, { staffId: salon.staffId, timeOffId: id });
    expect(await send(salon, now)).toEqual([]);
  });

  it('that owners enter, or decide for themselves, sends nothing', async () => {
    const { salon } = await withRequest();
    await send(salon, now);
    await addTimeOff(db, boss(salon), salon.staffId, days);
    expect(await send(salon, now)).toEqual([]);
  });
});
