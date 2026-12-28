import { addTestAppointment } from '@bookly/db/testing';
import type {
  BusinessResponse,
  CalendarResponse,
  InvitationResponse,
  MemberListResponse,
  StaffResponse,
} from '@bookly/shared';
import { startApi, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
let maren: TestUser;
beforeAll(async () => {
  api = await startApi();
  [owner, maren] = [await api.signUp(), await api.signUp()];
});
afterAll(() => api.stop());

const DAY = '2099-12-28';

/** Maren, who signs in, and Soren, who does not. Each has one appointment. */
async function newBusiness({ withProfile = true } = {}) {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Calendar', timezone: 'UTC', currency: 'EUR' });
  const { id } = created.body as BusinessResponse;
  const path = `/businesses/${id}`;
  const invited = await api
    .call('post', `${path}/invitations`, owner.token)
    .send({ email: maren.email, role: 'staff' });
  const token = (invited.body as InvitationResponse).url.split('/').at(-1);
  await api.call('post', '/invitations/accept', maren.token).send({ token });
  const { members } = (await api.call('get', `${path}/members`, owner.token))
    .body as MemberListResponse;
  const login = members.find(({ email }) => email === maren.email)?.id;
  const add = async (name: string, membershipId: string | null, hour: string) => {
    const staff = await api
      .call('post', `${path}/staff`, owner.token)
      .send({ name, title: null, membershipId, serviceIds: [] });
    const { id: staffId } = staff.body as StaffResponse;
    const appointment = await addTestAppointment(api.db, {
      ...{ tenantId: id, staffId, startsAt: new Date(`${DAY}T${hour}:00Z`) },
      endsAt: new Date(`${DAY}T${hour}:45Z`),
    });
    return { staffId, appointmentId: appointment.id };
  };
  const hers = await add('Maren', withProfile ? (login ?? null) : null, '10');
  const his = await add('Soren', null, '11');
  await api.db.withTenant(id, (tx) =>
    tx.customer.updateMany({ where: { tenantId: id }, data: { phone: '+45 12' } }),
  );
  await api.db.withTenant(id, (tx) =>
    tx.customer.updateMany({
      where: { appointments: { some: { id: hers.appointmentId } } },
      data: { email: 'freja@bookly.test' },
    }),
  );
  return {
    ...{ id, hers, his },
    open: (user: TestUser | undefined, query = `from=${DAY}&to=${DAY}`) =>
      api.call('get', `${path}/calendar?${query}`, user?.token),
  };
}

it('shows owners everyone, with the contact details of customers', async () => {
  const { open, hers, his } = await newBusiness();
  const response = await open(owner);
  expect(response.status).toBe(200);
  const { staff, appointments } = response.body as CalendarResponse;
  expect(staff).toEqual([
    { id: hers.staffId, name: 'Maren', photoUrl: null, active: true },
    { id: his.staffId, name: 'Soren', photoUrl: null, active: true },
  ]);
  expect(appointments.map(({ id }) => id)).toEqual([hers.appointmentId, his.appointmentId]);
  expect(appointments[0]?.customer).toEqual({
    id: expect.any(String) as string,
    ...{ name: 'Freja', phone: '+45 12', hasEmail: true, email: 'freja@bookly.test' },
  });
});

it('shows staff only themselves, and no email of a customer', async () => {
  const { open, hers, his } = await newBusiness();
  for (const query of ['', `&staffId=${hers.staffId}`]) {
    const response = await open(maren, `from=${DAY}&to=${DAY}${query}`);
    expect(response.status).toBe(200);
    const { staff, appointments } = response.body as CalendarResponse;
    expect(staff.map(({ id }) => id)).toEqual([hers.staffId]);
    expect(appointments.map(({ id }) => id)).toEqual([hers.appointmentId]);
    expect(appointments[0]?.customer).toEqual({
      ...{ name: 'Freja', phone: '+45 12', hasEmail: true },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/bookly\.test|Soren/);
  }
  const his1 = await open(maren, `from=${DAY}&to=${DAY}&staffId=${his.staffId}`);
  expect(his1.status).toBe(403);
  expect(his1.body).toMatchObject({ code: 'ROLE_NOT_ALLOWED' });
});

it('is empty for a login without a profile', async () => {
  const { open, hers } = await newBusiness({ withProfile: false });
  const response = await open(maren);
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ staff: [], appointments: [], timeOff: [], hours: null });
  expect((await open(maren, `from=${DAY}&to=${DAY}&staffId=${hers.staffId}`)).status).toBe(403);
});

it('finds nobody of another business', async () => {
  const [mine, other] = [await newBusiness(), await newBusiness()];
  const response = await mine.open(owner, `from=${DAY}&to=${DAY}&staffId=${other.his.staffId}`);
  expect(response.status).toBe(404);
  expect(response.body).toMatchObject({ code: 'STAFF_NOT_FOUND' });
});

it('refuses input that is not valid, and people who are not signed in', async () => {
  const { open } = await newBusiness();
  for (const query of [
    '',
    `from=${DAY}`,
    'from=tomorrow&to=tomorrow',
    `from=${DAY}&to=2099-12-27`,
    'from=2099-12-01&to=2099-12-08',
    `from=${DAY}&to=${DAY}&staffId=maren`,
  ]) {
    const response = await open(owner, query);
    expect(response.status, query).toBe(400);
    expect(response.body).toMatchObject({ code: 'INVALID_INPUT' });
  }
  expect((await open(owner, 'from=2099-12-01&to=2099-12-07')).status).toBe(200);
  expect((await open(undefined)).status).toBe(401);
});
