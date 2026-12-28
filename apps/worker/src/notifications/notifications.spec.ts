import { randomUUID } from 'node:crypto';
import type { NotificationRef } from '@bookly/db';
import {
  addFailedNotification,
  addTestAppointment,
  loadTestEnv,
  openTestDatabase,
} from '@bookly/db/testing';
import { createBusiness, createStaff, retryNotification, type SendResult } from '@bookly/domain';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../env.js';
import { createMailer, type Email, type Mailer } from './mailer.js';
import { NotificationsService } from './notifications.service.js';

loadTestEnv();
const { db, createUser, cleanUp } = openTestDatabase();
const users: string[] = [];
afterAll(() => cleanUp(users));
afterEach(() => vi.restoreAllMocks());

const config = new ConfigService<Env, true>({
  ...{ WEB_URL: 'http://localhost:3000', FILES_URL: 'http://localhost:8000/files' },
  BOOKING_LINK_SECRET: 'x'.repeat(32),
});

// Far away, so that a worker on the same database leaves these alone.
const now = new Date('2098-06-02T08:00:00Z');

/** A business with this many emails that are due, each to another customer. */
async function withEmails(count: number) {
  const userId = await createUser();
  users.push(userId);
  const user = { id: userId, email: 'owner@bookly.test' };
  const business = { name: 'Atelier Nord', timezone: 'Europe/Copenhagen', currency: 'EUR' };
  const { id: tenantId } = await createBusiness(db, user, business);
  const person = { name: 'Maren', title: null, membershipId: null, serviceIds: [] };
  const { id: staffId } = await createStaff(db, { tenantId, userId }, person);
  const refs: NotificationRef[] = [];
  const addresses: string[] = [];
  for (let hour = 8; hour < 8 + count; hour++) {
    const startsAt = new Date(Date.UTC(2098, 5, 10, hour));
    const endsAt = new Date(startsAt.getTime() + 45 * 60_000);
    const { id } = await addTestAppointment(db, { tenantId, staffId, startsAt, endsAt });
    const email = `${randomUUID()}@bookly.test`;
    addresses.push(email);
    await db.withTenant(tenantId, (tx) =>
      tx.customer.updateMany({ where: { appointments: { some: { id } } }, data: { email } }),
    );
    const { id: notificationId } = await addFailedNotification(db, { tenantId, appointmentId: id });
    await retryNotification(db, { tenantId, now }, notificationId);
    refs.push({ notificationId, tenantId });
  }
  const statuses = async () =>
    db.withTenant(tenantId, async (tx) => {
      const rows = await tx.notification.findMany();
      return refs.map(({ notificationId }) => rows.find(({ id }) => id === notificationId)?.status);
    });
  // Only ours: others in this database may have emails that are due by then.
  const own = { ...db, findDueNotifications: () => Promise.resolve(refs) };
  const run = (mailer: Mailer) => new NotificationsService(own, mailer, config).sendDue(() => now);
  return { refs, addresses, statuses, run };
}

it('finds what is due, in every business', async () => {
  const { refs } = await withEmails(1);
  expect(await db.findDueNotifications(now, 100_000)).toEqual(expect.arrayContaining(refs));
  const before = new Date(now.getTime() - 1);
  expect(await db.findDueNotifications(before, 100_000)).not.toEqual(expect.arrayContaining(refs));
});

it('sends each email once, also with two workers', async () => {
  const { addresses, statuses, run } = await withEmails(3);
  const sent: Email[] = [];
  const mailer: Mailer = (email) => {
    sent.push(email);
    return Promise.resolve({ outcome: 'sent' });
  };
  await Promise.all([run(mailer), run(mailer)]);
  await run(mailer);
  expect(sent.map(({ to }) => to).sort()).toEqual(addresses.toSorted());
  expect(await statuses()).toEqual(['sent', 'sent', 'sent']);
  const first = sent.find(({ to }) => to === addresses[0]);
  expect(first?.subject).toBe('Your appointment at Atelier Nord');
  // On the clock of the business.
  expect(first?.text).toMatch(/Tuesday 10 June 2098\s+10:00–10:45/);
  expect(first?.text).not.toContain('Freja');
  expect(first?.text).toMatch(/http:\/\/localhost:3000\/manage\/[\w-]{43}/);
});

it('goes on after one that fails, and logs only IDs and codes', async () => {
  const log = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const { refs, statuses, run } = await withEmails(2);
  const results: SendResult[] = [{ outcome: 'refused', code: 'validation_error' }];
  await run(() => Promise.resolve(results.shift() ?? { outcome: 'sent' }));
  expect(await statuses()).toEqual(['failed', 'sent']);
  expect(log.mock.calls).toEqual([
    [`The email ${refs[0]?.notificationId} was not sent: validation_error`],
  ]);
});

it('stops when the quota is used up', async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  const { statuses, run } = await withEmails(2);
  const mailer = vi.fn<Mailer>(() => Promise.resolve({ outcome: 'quota', code: 'x' }));
  await run(mailer);
  expect(mailer).toHaveBeenCalledTimes(1);
  expect(await statuses()).toEqual(['pending', 'pending']);
});

it('really reaches Mailpit', async () => {
  const mailpitUrl = 'http://localhost:8025';
  const { addresses, statuses, run } = await withEmails(1);
  await run(createMailer({ from: 'hello@bookly.test', mailpitUrl }));
  expect(await statuses()).toEqual(['sent']);
  const search = `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${addresses[0]}`)}`;
  const found = (await (await fetch(search)).json()) as { messages: { Subject: string }[] };
  expect(found.messages.map(({ Subject }) => Subject)).toEqual([
    'Your appointment at Atelier Nord',
  ]);
  await fetch(search, { method: 'DELETE' });
});
