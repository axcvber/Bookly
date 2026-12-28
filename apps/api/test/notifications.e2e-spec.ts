import { randomUUID } from 'node:crypto';
import { addFailedNotification, addTestAppointment } from '@bookly/db/testing';
import type {
  BusinessResponse,
  FailedNotificationsResponse,
  Reminders,
  StaffResponse,
} from '@bookly/shared';
import { startApi, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());

async function newBusiness() {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Emails', timezone: 'UTC', currency: 'EUR' });
  const { id } = created.body as BusinessResponse;
  const path = `/businesses/${id}`;
  return {
    id,
    reminders: async () =>
      ((await api.call('get', `${path}/reminders`, owner.token)).body as Reminders).offsetsMin,
    setReminders: (body: object) => api.call('put', `${path}/reminders`, owner.token).send(body),
    failed: async () =>
      (
        (await api.call('get', `${path}/notifications/failed`, owner.token))
          .body as FailedNotificationsResponse
      ).notifications,
    change: (notificationId: string, action: 'retry' | 'dismiss') =>
      api.call('post', `${path}/notifications/${notificationId}/${action}`, owner.token),
    async addFailed() {
      const staff = await api
        .call('post', `${path}/staff`, owner.token)
        .send({ name: 'Maren', title: null, membershipId: null, serviceIds: [] });
      const { id: staffId } = staff.body as StaffResponse;
      const [startsAt, endsAt] = [
        new Date('2099-12-28T10:00:00Z'),
        new Date('2099-12-28T10:45:00Z'),
      ];
      const input = { tenantId: id, staffId, startsAt, endsAt };
      const appointment = await addTestAppointment(api.db, input);
      return addFailedNotification(api.db, { tenantId: id, appointmentId: appointment.id });
    },
  };
}

it('reminders start with 24 hours and can be changed, also to none', async () => {
  const business = await newBusiness();
  expect(await business.reminders()).toEqual([1440]);
  for (const [offsets, saved] of [
    [
      [60, 10_080, 1440],
      [10_080, 1440, 60],
    ],
    [[], []],
  ]) {
    const response = await business.setReminders({ offsetsMin: offsets });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ offsetsMin: saved });
    expect(await business.reminders()).toEqual(saved);
  }
});

it.each([
  ['too soon', [59]],
  ['too early', [10_081]],
  ['too many', [60, 120, 180, 240]],
  ['the same twice', [60, 60]],
  ['half a minute', [60.5]],
])('refuses reminders that are %s', async (_, offsetsMin) => {
  const business = await newBusiness();
  const response = await business.setReminders({ offsetsMin });
  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({ code: 'INVALID_INPUT' });
  expect(await business.reminders()).toEqual([1440]);
});

it('lists what could not be sent, until it is dismissed', async () => {
  const [business, other] = [await newBusiness(), await newBusiness()];
  const { id } = await business.addFailed();
  expect(await business.failed()).toEqual([
    {
      ...{ id, type: 'confirmation' },
      about: {
        ...{ kind: 'appointment', service: 'Haircut', staff: 'Maren' },
        startsAt: '2099-12-28T10:00:00.000Z',
      },
      recipient: { kind: 'customer', name: 'Freja', phone: null },
      isAddressRefused: true,
    },
  ]);
  expect(await other.failed()).toEqual([]);
  expect((await other.change(id, 'dismiss')).status).toBe(404);
  expect((await business.change(id, 'dismiss')).status).toBe(204);
  expect((await business.change(id, 'dismiss')).status).toBe(204);
  expect(await business.failed()).toEqual([]);
});

it('tries again', async () => {
  const business = await newBusiness();
  const { id } = await business.addFailed();
  expect((await business.change(id, 'retry')).status).toBe(204);
  expect(await business.failed()).toEqual([]);
});

it('refuses an email that does not exist, or an ID that is none', async () => {
  const business = await newBusiness();
  const missing = await business.change(randomUUID(), 'retry');
  expect(missing.status).toBe(404);
  expect(missing.body).toMatchObject({ code: 'NOTIFICATION_NOT_FOUND' });
  expect((await business.change('x', 'retry')).status).toBe(400);
});
