import { randomUUID } from 'node:crypto';
import { addTestAppointment } from '@bookly/db/testing';
import type {
  AvailabilityResponse,
  BookingChoicesResponse,
  BusinessResponse,
  CustomerSearchResponse,
  InvitationResponse,
  ManualBookingResponse,
  MemberListResponse,
  ServiceResponse,
  StaffResponse,
} from '@bookly/shared';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
let maren: TestUser;
beforeAll(async () => {
  api = await startApi();
  [owner, maren] = [await api.signUp(), await api.signUp()];
});
afterAll(() => api.stop());

/** A Monday. Everyone works from 09:00 to 17:00. */
const DAY = '2099-12-28';

/** Maren, who signs in, and Soren, who does not. Both cut hair. */
async function newBusiness() {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'By hand', timezone: 'Europe/Copenhagen', currency: 'EUR' });
  const { id } = created.body as BusinessResponse;
  const sendAs = (user?: TestUser) => (method: HttpMethod, path: string, body?: object) => {
    const call = api.call(method, `/businesses/${id}${path}`, user?.token);
    return body ? call.send(body) : call;
  };
  const send = sendAs(owner);
  const invited = await send('post', '/invitations', { email: maren.email, role: 'staff' });
  const token = (invited.body as InvitationResponse).url.split('/').at(-1);
  await api.call('post', '/invitations/accept', maren.token).send({ token });
  const { members } = (await send('get', '/members')).body as MemberListResponse;
  const service = await send('post', '/services', {
    ...{ name: 'Haircut', categoryId: null, description: null, durationMin: 60 },
    ...{ bufferBeforeMin: 0, bufferAfterMin: 0, priceMinor: 8500, currency: 'EUR' },
  });
  const { id: serviceId } = service.body as ServiceResponse;
  const add = async (name: string, email?: string) => {
    const membershipId = members.find((member) => member.email === email)?.id ?? null;
    const person = { name, title: null, membershipId, serviceIds: [serviceId] };
    return ((await send('post', '/staff', person)).body as StaffResponse).id;
  };
  const [marenId, sorenId] = [await add('Maren', maren.email), await add('Soren')];
  const input = (changes: object = {}) => ({
    ...{ serviceId, staffId: marenId, date: DAY, startMin: 600 },
    customer: { name: 'Freja', email: '', phone: '+45 12 34 56 78' },
    price: { minor: 8500, currency: 'EUR' },
    idempotencyKey: randomUUID(),
    ...changes,
  });
  return {
    ...{ id, send, sendAs, sendAsMaren: sendAs(maren), serviceId, marenId, sorenId, input },
    find: (appointmentId: string) =>
      api.db.withTenant(id, (tx) =>
        tx.appointment.findUniqueOrThrow({ where: { id: appointmentId } }),
      ),
  };
}

it('books, suggests times, moves and cancels', async () => {
  const { send, input, serviceId, marenId, sorenId, find } = await newBusiness();
  const choices = (await send('get', '/appointments/choices')).body as BookingChoicesResponse;
  expect(choices).toEqual({
    currency: 'EUR',
    services: [
      {
        ...{ id: serviceId, name: 'Haircut', durationMin: 60, priceMinor: 8500 },
        staffIds: [marenId, sorenId],
      },
    ],
    staff: [
      { id: marenId, name: 'Maren' },
      { id: sorenId, name: 'Soren' },
    ],
  });

  const body = input();
  const booked = await send('post', '/appointments', body);
  expect(booked.status).toBe(201);
  const { id } = booked.body as ManualBookingResponse;
  // The same request again, for example after a lost answer.
  expect((await send('post', '/appointments', body)).body).toEqual({ id });
  // 10:00 in Copenhagen in winter.
  expect((await find(id)).startsAt.toISOString()).toBe(`${DAY}T09:00:00.000Z`);

  const query = `staffId=${marenId}&from=${DAY}&to=${DAY}`;
  const times = async (what: string) => {
    const response = await send('get', `/appointments/times?${query}&${what}`);
    expect(response.status).toBe(200);
    return (response.body as AvailabilityResponse).times;
  };
  expect(await times(`serviceId=${serviceId}`)).not.toContain(`${DAY}T09:00:00.000Z`);
  expect(await times(`appointmentId=${id}`)).toContain(`${DAY}T09:00:00.000Z`);

  const move = (changes: object) =>
    send('post', `/appointments/${id}/move`, { staffId: marenId, date: DAY, ...changes });
  const outside = await move({ startMin: 1200 });
  expect(outside.status).toBe(409);
  expect(outside.body).toMatchObject({ code: 'OUTSIDE_WORKING_TIME' });
  expect((await move({ startMin: 1200, isOutsideAccepted: true })).status).toBe(204);
  expect((await move({ startMin: 660, staffId: sorenId })).status).toBe(204);
  expect(await find(id)).toMatchObject({ staffId: sorenId, status: 'confirmed' });

  expect((await send('post', `/appointments/${id}/cancel`)).status).toBe(204);
  expect((await find(id)).status).toBe('cancelled');
  const late = await move({ startMin: 600 });
  expect(late.body).toMatchObject({ code: 'APPOINTMENT_NOT_CHANGEABLE' });
});

it('marks a no-show and takes it back', async () => {
  const { id: tenantId, send, marenId, find } = await newBusiness();
  const startsAt = new Date(Date.now() - 7_200_000);
  const endsAt = new Date(Date.now() - 3_600_000);
  const { id } = await addTestAppointment(api.db, { tenantId, staffId: marenId, startsAt, endsAt });
  expect((await send('post', `/appointments/${id}/no-show`)).status).toBe(204);
  expect((await find(id)).status).toBe('no_show');
  expect((await send('post', `/appointments/${id}/undo-no-show`)).status).toBe(204);
  expect((await find(id)).status).toBe('completed');
});

it('keeps staff to their own appointments and customers', async () => {
  const { send, sendAsMaren, input, marenId, sorenId } = await newBusiness();
  const his = await send('post', '/appointments', input({ staffId: sorenId }));
  const { id } = his.body as ManualBookingResponse;
  const target = { staffId: marenId, date: DAY, startMin: 700 };
  for (const action of ['move', 'cancel', 'no-show', 'undo-no-show']) {
    const response = await sendAsMaren('post', `/appointments/${id}/${action}`, target);
    expect(response.status, action).toBe(404);
    expect(response.body).toMatchObject({ code: 'APPOINTMENT_NOT_FOUND' });
  }
  const forHim = await sendAsMaren('post', '/appointments', input({ staffId: sorenId }));
  expect(forHim.status).toBe(403);
  const choices = await sendAsMaren('get', '/appointments/choices');
  expect(JSON.stringify(choices.body)).not.toMatch(new RegExp(`Soren|${sorenId}`));

  const search = async (run: typeof send, query: string) =>
    ((await run('post', '/customers/search', { query })).body as CustomerSearchResponse).customers;
  expect(await search(send, '1234')).toMatchObject([{ name: 'Freja', email: null }]);
  expect(await search(sendAsMaren, '1234')).toEqual([]);
  const customer = { name: 'Frida', email: 'frida@bookly.test', phone: null };
  await sendAsMaren('post', '/appointments', input({ customer }));
  const own = await search(sendAsMaren, 'fri');
  expect(own).toMatchObject([{ name: 'Frida', phone: null }]);
  expect(own[0]).not.toHaveProperty('email');
});

it('reaches nothing in another business', async () => {
  const [mine, other] = [await newBusiness(), await newBusiness()];
  const theirs = await other.send('post', '/appointments', other.input());
  const { id } = theirs.body as ManualBookingResponse;
  const cancelled = await mine.send('post', `/appointments/${id}/cancel`);
  expect(cancelled.status).toBe(404);
  const { customerId } = await other.find(id);
  for (const [changes, code] of [
    [{ staffId: other.marenId }, 'STAFF_NOT_FOUND'],
    [{ serviceId: other.serviceId }, 'SERVICE_NOT_FOUND'],
    [{ customer: { id: customerId } }, 'CUSTOMER_NOT_FOUND'],
  ] as const) {
    const response = await mine.send('post', '/appointments', mine.input(changes));
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code });
  }
  const found = await mine.send('post', '/customers/search', { query: 'freja' });
  expect(found.body).toEqual({ customers: [] });
  expect((await other.find(id)).status).toBe('confirmed');
});

it('refuses input that is not valid', async () => {
  const { send, input, serviceId, marenId } = await newBusiness();
  const id = randomUUID();
  const day = `from=${DAY}&to=${DAY}`;
  const requests: [HttpMethod, string, object?][] = [
    ['post', '/appointments', input({ startMin: 1440 })],
    ['post', '/appointments', input({ date: '28.12.2099' })],
    ['post', '/appointments', input({ customer: { name: ' ', email: null, phone: null } })],
    ['post', '/appointments', input({ customer: { id, name: 'Both' } })],
    ['post', '/appointments', input({ customer: { name: 'Freja', email: null, phone: 'none' } })],
    ['post', '/appointments', input({ idempotencyKey: 'x' })],
    ['post', '/appointments/x/cancel'],
    ['post', '/appointments/x/no-show'],
    ['post', '/appointments/x/undo-no-show'],
    ['post', `/appointments/${id}/move`, { date: DAY, startMin: 600 }],
    ['get', `/appointments/times?staffId=${marenId}&${day}`],
    [
      'get',
      `/appointments/times?staffId=${marenId}&serviceId=${serviceId}&appointmentId=${id}&${day}`,
    ],
    [
      'get',
      `/appointments/times?staffId=${marenId}&serviceId=${serviceId}&from=2099-01-01&to=${DAY}`,
    ],
    ['post', '/customers/search', { query: ' f ' }],
  ];
  for (const [method, path, body] of requests) {
    const response = await send(method, path, body);
    expect(response.status, `${path} ${JSON.stringify(body)}`).toBe(400);
    expect(response.body).toMatchObject({ code: 'INVALID_INPUT' });
  }
});
