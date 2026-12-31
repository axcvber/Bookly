import { randomUUID } from 'node:crypto';
import {
  addDays,
  dateIn,
  weekdays,
  type AvailabilityResponse,
  type BookedResponse,
  type BusinessResponse,
  type ManageResponse,
  type ServiceResponse,
  type StaffResponse,
} from '@bookly/shared';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());

const timezone = 'Europe/Copenhagen';
const soon = () => addDays(dateIn(timezone, new Date()), 7);

/** An appointment in a week with the first of two people, who work 09:00 to 12:00. */
async function newBooking() {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: `Manage ${randomUUID().slice(0, 8)}`, timezone, currency: 'EUR' });
  const { id, slug, name } = created.body as BusinessResponse;
  const send = async <T>(method: HttpMethod, path: string, body: object) => {
    const response = await api.call(method, `/businesses/${id}${path}`, owner.token).send(body);
    expect(response.status).toBeLessThan(300);
    return response.body as T;
  };
  const { id: serviceId } = await send<ServiceResponse>('post', '/services', {
    ...{ name: 'Haircut', categoryId: null, description: null, durationMin: 45 },
    ...{ bufferBeforeMin: 0, bufferAfterMin: 15, priceMinor: 8500, currency: 'EUR' },
  });
  const staffIds: string[] = [];
  for (const staffName of ['Maren', 'Soren']) {
    const person = { name: staffName, title: null, membershipId: null, serviceIds: [serviceId] };
    const { id: staffId } = await send<StaffResponse>('post', '/staff', person);
    const hours = weekdays.map((weekday) => ({ weekday, startMin: 540, endMin: 720 }));
    await send('put', `/staff/${staffId}/hours`, { hours });
    staffIds.push(staffId);
  }
  await send('put', '/published', { isPublished: true });
  const [maren = '', soren = ''] = staffIds;
  const free = await api
    .call('get', `/public/businesses/${slug}/availability`)
    .query({ serviceId, staffId: maren, from: soon(), to: soon() });
  const [startsAt = ''] = (free.body as AvailabilityResponse).times;
  const book = async (changes: object = {}) => {
    const response = await api.call('post', `/public/businesses/${slug}/appointments`).send({
      ...{ serviceId, staffId: maren, startsAt, idempotencyKey: randomUUID() },
      customer: { name: 'Freja Lund', email: 'freja@bookly.test', phone: '+45 12 34 56 78' },
      price: { minor: 8500, currency: 'EUR' },
      ...changes,
    });
    expect(response.status).toBe(201);
    return response.body as BookedResponse;
  };
  const { manageToken: token } = await book();
  const path = `/public/appointments/${token}`;
  return {
    ...{ id, slug, name, maren, soren, startsAt, token, path, book },
    show: async () => (await api.call('get', path)).body as ManageResponse,
    times: (query: object = {}) =>
      api
        .call('get', `${path}/availability`)
        .query({ staffId: maren, from: soon(), to: soon(), ...query }),
    move: (body: object) => api.call('post', `${path}/move`).send(body),
    cancel: () => api.call('post', `${path}/cancel`),
  };
}

it('shows exactly this, and nothing about the customer', async () => {
  const { show, slug, name, maren, soren, startsAt } = await newBooking();
  const start = Date.parse(startsAt);
  const person = (id: string, staffName: string) => ({ id, name: staffName, photoUrl: null });
  const today = dateIn(timezone, new Date());
  expect(await show()).toEqual({
    ...{
      state: 'upcoming',
      service: 'Haircut',
      startsAt,
      priceMinor: 8500,
      paidMinor: 0,
      currency: 'EUR',
    },
    endsAt: new Date(start + 45 * 60_000).toISOString(),
    staff: person(maren, 'Maren'),
    policies: { freeCancellationMin: 1440, customersCanReschedule: true, keepsLatePayment: true },
    freeUntil: new Date(start - 86_400_000).toISOString(),
    ...{ isFree: true, canCancel: true, canMove: true },
    staffChoices: [person(maren, 'Maren'), person(soren, 'Soren')],
    business: {
      ...{ name, slug, address: null, phone: null, contactEmail: null, accentColor: null },
      ...{ logoUrl: null, coverUrl: null, timezone, today, lastDay: addDays(today, 60) },
    },
  } satisfies ManageResponse);
});

it('moves to a free time of someone else, and frees the old one', async () => {
  const { times, move, show, book, soren } = await newBooking();
  const response = await times({ staffId: soren });
  expect(response.status).toBe(200);
  const startsAt = (response.body as AvailabilityResponse).times.at(-1);
  // Twice, like after a lost answer.
  for (let time = 0; time < 2; time++) {
    expect((await move({ startsAt, staffId: soren })).status).toBe(204);
  }
  expect(await show()).toMatchObject({ startsAt, staff: { name: 'Soren' } });
  await book();
});

it('stays where it was when the new time was just taken', async () => {
  const { book, move, show, soren, startsAt } = await newBooking();
  await book({ staffId: soren });
  const response = await move({ startsAt, staffId: soren });
  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ code: 'SLOT_TAKEN' });
  expect(await show()).toMatchObject({ startsAt, staff: { name: 'Maren' } });
});

it('cancels, safe to repeat, and cannot be moved then', async () => {
  const { cancel, show, move, times, maren, startsAt, book } = await newBooking();
  for (let time = 0; time < 2; time++) expect((await cancel()).status).toBe(204);
  expect(await show()).toMatchObject({ state: 'cancelled', canCancel: false, canMove: false });
  for (const response of [await move({ startsAt, staffId: maren }), await times()]) {
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'APPOINTMENT_NOT_CHANGEABLE' });
  }
  await book();
});

it('refuses input that is not valid', async () => {
  const { move, times, startsAt, maren } = await newBooking();
  for (const response of [
    await move({ startsAt: 'tomorrow', staffId: maren }),
    await move({ startsAt, staffId: null }),
    await times({ to: addDays(soon(), 14) }),
    await times({ staffId: 'maren' }),
  ]) {
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'INVALID_INPUT' });
  }
});

it('answers 404 for every wrong link', async () => {
  const { token, maren, startsAt } = await newBooking();
  for (const wrong of ['x', token.slice(1), randomUUID(), '%00', 'a'.repeat(3000)]) {
    const path = `/public/appointments/${wrong}`;
    const query = { staffId: maren, from: soon(), to: soon() };
    for (const response of [
      await api.call('get', path),
      await api.call('get', `${path}/availability`).query(query),
      await api.call('post', `${path}/cancel`),
      await api.call('post', `${path}/move`).send({ startsAt, staffId: maren }),
    ]) {
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'APPOINTMENT_NOT_FOUND' });
    }
  }
});
