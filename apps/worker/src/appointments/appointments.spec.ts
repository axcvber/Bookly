import { randomUUID } from 'node:crypto';
import type { AppointmentStatus } from '@bookly/db';
import { addTestAppointment, loadTestEnv, openTestDatabase } from '@bookly/db/testing';
import { createBusiness, createStaff } from '@bookly/domain';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { AppointmentsQueue, QUEUE } from './appointments.queue.js';
import { AppointmentsService } from './appointments.service.js';

loadTestEnv();
const { db, createUser, cleanUp } = openTestDatabase();
const users: string[] = [];
afterAll(() => cleanUp(users));
afterEach(() => vi.restoreAllMocks());

const hour = 3_600_000;
const now = new Date();

/** A business with one appointment that started this many hours ago and takes one. */
async function withAppointment(hoursAgo: number, status: AppointmentStatus) {
  const userId = await createUser();
  users.push(userId);
  const input = { name: 'Worker', timezone: 'UTC', currency: 'EUR' };
  const user = { id: userId, email: 'owner@bookly.test' };
  const { id: tenantId } = await createBusiness(db, user, input);
  const person = { name: 'Maren', title: null, membershipId: null, serviceIds: [] };
  const { id: staffId } = await createStaff(db, { tenantId, userId }, person);
  const startsAt = new Date(now.getTime() - hoursAgo * hour);
  const endsAt = new Date(startsAt.getTime() + hour);
  // A hold of these tests runs out when the appointment would end.
  const { id } = await addTestAppointment(db, { tenantId, staffId, status, startsAt, endsAt });
  const statusNow = async () =>
    (await db.withTenant(tenantId, (tx) => tx.appointment.findUniqueOrThrow({ where: { id } })))
      .status;
  return { ref: { appointmentId: id, tenantId }, statusNow };
}

it('settles what is due, in every business, and leaves the rest', async () => {
  const cases = [
    [3, 'held', 'expired'],
    [3, 'confirmed', 'completed'],
    [3, 'cancelled', 'cancelled'],
    [0.5, 'confirmed', 'confirmed'],
    [-3, 'held', 'held'],
  ] as const;
  const created = await Promise.all(cases.map(([ago, status]) => withAppointment(ago, status)));
  await new AppointmentsService(db).settleDue(now);
  expect(await Promise.all(created.map(({ statusNow }) => statusNow()))).toEqual(
    cases.map(([, , after]) => after),
  );
});

it('goes on after one that fails, and logs only its ID and a code', async () => {
  const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const { ref, statusNow } = await withAppointment(3, 'confirmed');
  const missing = { appointmentId: randomUUID(), tenantId: ref.tenantId };
  const failing = { ...db, findDueAppointments: () => Promise.resolve([missing, ref]) };
  await new AppointmentsService(failing).settleDue(now);
  expect(await statusNow()).toBe('completed');
  expect(log.mock.calls).toEqual([
    [`Could not settle the appointment ${missing.appointmentId}: APPOINTMENT_NOT_FOUND`],
  ]);
});

it('has one schedule, however often and on however many workers it starts', async () => {
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const REDIS_URL = 'redis://localhost:6379';
  const start = async () => {
    const queue = new AppointmentsQueue(
      new ConfigService({ REDIS_URL }),
      new AppointmentsService(db),
    );
    await queue.onApplicationBootstrap();
    return queue;
  };
  const [one, two] = [await start(), await start()];
  await one.onApplicationShutdown();
  const three = await start();
  const queue = new Queue(QUEUE, { connection: { url: REDIS_URL } });
  try {
    expect(await queue.getJobSchedulers()).toMatchObject([{ key: 'settle', every: 60_000 }]);
  } finally {
    await Promise.all([two.onApplicationShutdown(), three.onApplicationShutdown(), queue.close()]);
  }
});
