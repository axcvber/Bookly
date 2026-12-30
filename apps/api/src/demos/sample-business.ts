import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Database } from '@bookly/db';
import {
  acceptInvitation,
  addTimeOff,
  bookManually,
  cancelAppointment,
  checkImage,
  createAppointment,
  createBusiness,
  createService,
  createServiceCategory,
  createStaff,
  decideTimeOff,
  findAvailability,
  inviteMember,
  listMembers,
  markNoShow,
  newImageKey,
  saveHoliday,
  setImage,
  setOverride,
  setPublished,
  setReminders,
  setServiceActive,
  setStaffPhoto,
  setWeeklyHours,
  settleAppointment,
  updateProfile,
  type VerifiedUser,
} from '@bookly/domain';
import { addDays, dateIn, DEMO_EMAIL_DOMAIN, weekdayOf, type WeeklyShift } from '@bookly/shared';
import type { FilesService } from '../files/files.service.js';

export type DemoRole = 'owner' | 'admin' | 'staff';

const photos = new URL('../../assets/demo/', import.meta.url);

const at = (hours: number, minutes = 0) => hours * 60 + minutes;
const day = (weekday: number, startMin: number, endMin: number): WeeklyShift => ({
  ...{ weekday, startMin, endMin },
});
/** Two times with a break in between. */
const split = (weekday: number, start: number, from: number, to: number, end: number) => [
  day(weekday, start, from),
  day(weekday, to, end),
];

const wholeDays = { startMin: null, endMin: null };

/**
 * What someone sees who tries Bookly: the business of the design. It is built with
 * the same functions as a real one, so all rules apply to it. Every new feature
 * adds its own data here.
 */
export async function createSampleBusiness(
  { db, files, linkSecret }: { db: Database; files: FilesService; linkSecret: string },
  { id, people, now }: { id: string; people: Record<DemoRole, VerifiedUser>; now: Date },
): Promise<{ slug: string }> {
  const currency = 'EUR';
  const timezone = 'Europe/Copenhagen';
  const business = await createBusiness(
    db,
    people.owner,
    { name: 'Atelier Nord', timezone, currency },
    id,
  );
  const actor = { tenantId: id, userId: people.owner.id };
  const moment = { ...actor, now };

  const saveImage = async (
    photo: string,
    kind: 'cover' | 'staff',
    commit: (key: string) => Promise<{ unusedKey: string | null }>,
  ) => {
    const body = await readFile(new URL(`${photo}.jpg`, photos));
    const image = checkImage(body);
    const key = newImageKey(id, kind, image);
    await files.replace({ key, body, type: image.type }, () => commit(key));
  };

  for (const role of ['admin', 'staff'] as const) {
    const { token } = await inviteMember(
      db,
      { ...moment, linkSecret },
      { email: people[role].email, role },
    );
    await acceptInvitation(db, { user: people[role], token, now });
  }
  await updateProfile(db, moment, {
    ...{ name: business.name, slug: business.slug, timezone, currency, accentColor: null },
    ...{ address: 'Bredgade 42, København', phone: '+45 12 34 56 78', contactEmail: null },
    country: 'DK',
  });
  await saveImage('studio', 'cover', (key) => setImage(db, actor, 'cover', key));

  const hair = await createServiceCategory(db, actor, 'Hair');
  const care = await createServiceCategory(db, actor, 'Treatments');
  const prices = new Map<string, number>();
  const service = async (
    category: { id: string },
    name: string,
    description: string,
    { minutes, buffer = 0, price }: { minutes: number; buffer?: number; price: number },
  ) => {
    const created = await createService(db, actor, {
      ...{ name, description, categoryId: category.id, durationMin: minutes },
      ...{ bufferBeforeMin: 0, bufferAfterMin: buffer, priceMinor: price * 100, currency },
    });
    prices.set(created.id, created.priceMinor);
    return created.id;
  };
  const haircut = await service(hair, 'Architectural haircut', 'With a wash and a blow-dry.', {
    ...{ minutes: 45, buffer: 15, price: 85 },
  });
  const scissorCut = await service(hair, 'Scissor cut', 'A classic cut without clippers.', {
    ...{ minutes: 45, price: 70 },
  });
  const trim = await service(hair, 'Fringe and neck trim', 'To stay in shape between two cuts.', {
    ...{ minutes: 30, price: 45 },
  });
  const balayage = await service(hair, 'Balayage & gloss', 'Soft highlights, painted by hand.', {
    ...{ minutes: 60, buffer: 15, price: 145 },
  });
  const scalp = await service(care, 'Scalp therapy', 'A massage and a mask for a calm scalp.', {
    ...{ minutes: 60, buffer: 15, price: 110 },
  });
  const perm = await service(hair, 'Perm', 'We no longer offer it.', { minutes: 90, price: 120 });
  await setServiceActive(db, actor, perm, false);

  const members = await listMembers(db, actor);
  const login = members.find(({ role }) => role === 'staff')?.id ?? null;
  const person = async (
    { name, title, photo }: { name: string; title: string; photo: string },
    serviceIds: string[],
    hours: WeeklyShift[],
    membershipId: string | null = null,
  ) => {
    const staff = await createStaff(db, actor, { name, title, serviceIds, membershipId });
    await setWeeklyHours(db, moment, staff.id, hours);
    await saveImage(photo, 'staff', (key) => setStaffPhoto(db, actor, staff.id, key));
    return staff.id;
  };
  const maren = await person(
    { name: 'Maren Lindholm', title: 'Senior stylist', photo: 'maren' },
    [haircut, trim, balayage, scalp],
    [
      ...[1, 2, 3].flatMap((weekday) => split(weekday, at(9), at(12, 30), at(13, 15), at(18))),
      ...split(4, at(10), at(13, 30), at(14, 15), at(19, 30)),
      ...split(5, at(9), at(12, 30), at(13, 15), at(17, 30)),
      ...split(6, at(9, 30), at(12, 30), at(13), at(15, 30)),
    ],
    login,
  );
  const soren = await person(
    { name: 'Soren Kjær', title: 'Stylist', photo: 'soren' },
    [haircut, scissorCut, trim, scalp],
    [2, 3, 4, 5, 6].flatMap((weekday) => split(weekday, at(10), at(13), at(13, 45), at(18))),
  );
  const nadia = await person(
    { name: 'Nadia Rahimi', title: 'Colourist', photo: 'nadia' },
    [haircut, balayage],
    [1, 2, 3, 4, 5].flatMap((weekday) => split(weekday, at(9), at(12), at(12, 45), at(17))),
  );
  await person(
    { name: 'Ida Holm', title: 'Scalp therapist', photo: 'ida' },
    [scalp],
    [1, 3, 5].map((weekday) => day(weekday, at(9), at(15))),
  );

  const today = dateIn(timezone, now);
  /** The first such weekday that is at least this many days away. */
  const next = (weekday: number, days: number) => {
    const from = addDays(today, days);
    return addDays(from, (weekday - weekdayOf(from) + 7) % 7);
  };
  await setOverride(db, moment, maren, {
    date: next(4, 7),
    shifts: [{ startMin: at(9), endMin: at(13) }],
  });
  const holiday = next(2, 14);
  await addTimeOff(db, moment, soren, {
    ...{ startsOn: holiday, endsOn: addDays(holiday, 2), ...wholeDays, reason: 'Holiday' },
  });

  // What Maren asked for herself: one is approved, one still waits.
  const byMaren = { tenantId: id, userId: people.staff.id, now };
  const course = next(5, 21);
  const approved = await addTimeOff(db, byMaren, maren, {
    ...{ startsOn: course, endsOn: course, ...wholeDays, reason: 'Course' },
  });
  await decideTimeOff(db, moment, approved.id, 'approved');
  const visit = next(3, 5);
  await addTimeOff(db, byMaren, maren, {
    ...{ startsOn: visit, endsOn: visit, startMin: at(14), endMin: at(16) },
    reason: 'Appointment',
  });
  const teamDay = next(1, 28);
  await saveHoliday(db, moment, null, {
    ...{ startsOn: teamDay, endsOn: teamDay, ...wholeDays, reason: 'Team day' },
  });

  await setPublished(db, moment, true);
  await setReminders(db, actor, { offsetsMin: [2880, 120] });

  const DAY = 86_400_000;
  /**
   * Books like a customer, from this many days away on. Which of the free times it
   * is depends on the weekday of the issue, so only its number is given.
   */
  const book = async (
    guest: string,
    [serviceId, staffId]: [string, string | null],
    days: number,
    choice: number,
  ) => {
    // Today and the past were booked before that, so today has a morning, too.
    const bookedAt = new Date(now.getTime() - (days <= 0 ? 14 * DAY : 0));
    const from = addDays(today, days);
    const to = days === 0 ? from : addDays(from, 3);
    const query = { tenantId: id, serviceId, staffId, from, to, now: bookedAt };
    const slots = await findAvailability(db, query);
    const priceMinor = prices.get(serviceId) ?? 0;
    const slot = slots[choice % slots.length];
    if (!slot) throw new Error('The sample business has no free time to book');
    const email = `${guest.toLowerCase().replaceAll(/[^a-z]+/g, '.')}@${DEMO_EMAIL_DOMAIN}`;
    const appointment = await createAppointment(
      db,
      { tenantId: id, now: bookedAt, source: 'page', status: 'confirmed', linkSecret },
      {
        ...{ serviceId, staffId, startsAt: slot.startsAt.toISOString() },
        customer: { name: guest, email, phone: '+45 20 30 40 50' },
        price: { minor: priceMinor, currency },
        idempotencyKey: randomUUID(),
      },
    );
    return appointment.id;
  };

  const past = [
    await book('Signe Hald', [haircut, maren], -8, 2),
    await book('Emil Toft', [scissorCut, soren], -8, 7),
    await book('Freja Lund', [balayage, nadia], -7, 4),
    await book('Oskar Friis', [trim, null], -6, 9),
    await book('Clara Winther', [scalp, null], -6, 3),
  ];
  const missed = await book('Noah Bech', [haircut, null], -7, 12);
  await cancelAppointment(db, { ...moment, actor: `user:${people.owner.id}` }, missed);
  // Nobody works on Sundays. Every other day has someone for each of these.
  if (weekdayOf(today) !== 7) {
    past.push(
      await book('Alma Krogh', [haircut, null], 0, 1),
      await book('Victor Dahl', [trim, null], 0, 9),
      await book('Liv Hansen', [scalp, null], 0, 13),
      await book('Emil Toft', [haircut, null], 0, 19),
    );
    const late = await book('Noah Bech', [trim, null], 0, 16);
    await cancelAppointment(db, { ...moment, actor: `user:${people.owner.id}` }, late);
  }
  // Only completes what is over.
  for (const appointment of past) {
    await settleAppointment(db, { tenantId: id, now }, appointment);
  }

  await book('Signe Hald', [balayage, maren], 1, 1);
  await book('Alma Krogh', [haircut, maren], 1, 9);
  await book('Emil Toft', [haircut, soren], 1, 5);
  await book('Freja Lund', [haircut, nadia], 2, 3);
  await book('Victor Dahl', [scalp, null], 2, 6);
  const unreachable = await book('Clara Winther', [trim, null], 3, 8);
  await book('Oskar Friis', [scissorCut, soren], 5, 4);
  await book('Liv Hansen', [balayage, null], 7, 10);
  await book('Alma Krogh', [scalp, maren], 9, 2);
  await book('Noah Bech', [haircut, null], 12, 0);
  // What the owner did by hand: someone who did not come, and someone who called.
  const [, , , didNotCome = ''] = past;
  await markNoShow(db, moment, didNotCome);
  await bookManually(
    db,
    { ...moment, linkSecret },
    {
      ...{ serviceId: trim, staffId: maren, date: next(1, 1), startMin: at(8) },
      // Before Maren starts, so it is free on every day.
      isOutsideAccepted: true,
      customer: { name: 'Karen Holst', email: null, phone: '+45 31 22 08 17' },
      price: { minor: prices.get(trim) ?? 0, currency },
      idempotencyKey: randomUUID(),
    },
  );

  await db.withTenant(id, async (tx) => {
    // Before their first appointment.
    const createdAt = new Date(now.getTime() - 14 * DAY);
    await tx.customer.updateMany({ where: { tenantId: id }, data: { createdAt } });
    for (const [name, notes] of [
      [
        'Signe Hald',
        'Allergic to ammonia, so only colour without it. Likes the seat by the window.',
      ],
      ['Emil Toft', 'Often ten minutes late.'],
    ] as const) {
      await tx.customer.updateMany({ where: { tenantId: id, name }, data: { notes } });
    }
  });

  // For the list of emails that were not sent. Set by hand, because nothing is sent to
  // the addresses of demos.
  await db.withTenant(id, (tx) =>
    tx.notification.updateMany({
      where: { appointmentId: unreachable, membershipId: null, type: 'confirmation' },
      data: { status: 'failed', attempts: 1, errorCode: 'ADDRESS_REFUSED' },
    }),
  );

  const cancelled = await book('Liv Hansen', [haircut, nadia], 4, 6);
  await cancelAppointment(db, { ...moment, actor: 'customer' }, cancelled);
  return { slug: business.slug };
}
