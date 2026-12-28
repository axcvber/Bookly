import { randomUUID } from 'node:crypto';
import { addTestAppointment } from '@bookly/db/testing';
import type {
  BusinessResponse,
  CustomerExport,
  CustomerListResponse,
  CustomerResponse,
  StaffResponse,
} from '@bookly/shared';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());

/** With one customer, called Freja, and one appointment. */
async function newBusiness(status: 'confirmed' | 'completed' = 'completed') {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Customers', timezone: 'UTC', currency: 'EUR' });
  const { id: tenantId } = created.body as BusinessResponse;
  const path = `/businesses/${tenantId}`;
  const staff = await api
    .call('post', `${path}/staff`, owner.token)
    .send({ name: 'Maren', title: null, membershipId: null, serviceIds: [] });
  const year = status === 'confirmed' ? '2099' : '2020';
  const appointment = await addTestAppointment(api.db, {
    ...{ tenantId, status, staffId: (staff.body as StaffResponse).id },
    startsAt: new Date(`${year}-12-28T10:00:00Z`),
    endsAt: new Date(`${year}-12-28T10:45:00Z`),
  });
  const { customerId: id } = await api.db.withTenant(tenantId, (tx) =>
    tx.appointment.findUniqueOrThrow({ where: { id: appointment.id } }),
  );
  const send = (method: HttpMethod, rest: string, body?: object) =>
    api.call(method, `${path}/customers${rest}`, owner.token).send(body);
  return {
    ...{ id, send },
    get: async () => (await send('get', `/${id}`)).body as CustomerResponse,
    list: async (query = '') =>
      ((await send('post', '/list', { query })).body as CustomerListResponse).customers,
  };
}

const freja = { name: 'Freja Lund', email: 'freja@bookly.test', phone: '+45 20 30 40 50' };

it('lists, shows and changes a customer', async () => {
  const { id, send, get, list } = await newBusiness();
  expect((await send('patch', `/${id}`, { ...freja, email: 'FREJA@bookly.test' })).status).toBe(
    204,
  );
  expect((await send('put', `/${id}/notes`, { notes: ' Likes tea ' })).status).toBe(204);
  const lastAt = '2020-12-28T10:00:00.000Z';
  expect(await list('lund')).toEqual([{ id, ...freja, nextAt: null, lastAt, noShows: 0 }]);
  expect(await list('nobody')).toEqual([]);
  expect(await get()).toMatchObject({
    ...{ id, ...freja, notes: 'Likes tea', upcoming: [], past: [{ startsAt: lastAt }] },
  });
  expect((await send('put', `/${id}/notes`, { notes: '' })).status).toBe(204);
  expect(await get()).toMatchObject({ notes: null });
});

it('exports and then erases', async () => {
  const { id, send, list } = await newBusiness();
  await send('patch', `/${id}`, freja);
  const exported = await send('get', `/${id}/export`);
  expect(exported.status).toBe(200);
  expect((exported.body as CustomerExport).customer).toMatchObject(freja);
  expect((exported.body as CustomerExport).appointments).toHaveLength(1);
  for (let round = 0; round < 2; round++) {
    expect((await send('post', `/${id}/erase`)).status).toBe(204);
  }
  expect(await list()).toEqual([]);
  const after = await send('get', `/${id}`);
  expect(after.status).toBe(404);
  expect(after.body).toMatchObject({ code: 'CUSTOMER_NOT_FOUND' });
});

it('does not erase someone with an upcoming appointment', async () => {
  const { id, send, get } = await newBusiness('confirmed');
  const response = await send('post', `/${id}/erase`);
  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ code: 'CUSTOMER_HAS_APPOINTMENTS' });
  expect(await get()).toMatchObject({ name: 'Freja', upcoming: [{ status: 'confirmed' }] });
});

it('refuses input that is not valid, and customers of others', async () => {
  const { id, send } = await newBusiness();
  const other = await newBusiness();
  for (const [method, path, body] of [
    ['post', '/list', { query: 'x'.repeat(101) }],
    ['post', '/list', { query: '', offset: -1 }],
    ['get', '/not-an-id', undefined],
    ['patch', `/${id}`, { ...freja, name: ' ' }],
    ['patch', `/${id}`, { ...freja, email: 'freja' }],
    ['patch', `/${id}`, { ...freja, phone: 'call me' }],
    ['put', `/${id}/notes`, { notes: 'x'.repeat(2001) }],
  ] as const) {
    const response = await send(method, path, body);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'INVALID_INPUT' });
  }
  for (const unknown of [other.id, randomUUID()]) {
    for (const [method, path, body] of [
      ['get', '', undefined],
      ['patch', '', freja],
      ['put', '/notes', { notes: 'x' }],
      ['get', '/export', undefined],
      ['post', '/erase', undefined],
    ] as const) {
      const response = await send(method, `/${unknown}${path}`, body);
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'CUSTOMER_NOT_FOUND' });
    }
  }
});
