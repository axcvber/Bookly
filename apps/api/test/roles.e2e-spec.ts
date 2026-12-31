import { randomUUID } from 'node:crypto';
import type {
  BusinessResponse,
  HolidayResponse,
  InvitationResponse,
  MemberListResponse,
  OwnStaffResponse,
  ServiceResponse,
  StaffResponse,
  TimeOffResponse,
} from '@bookly/shared';
import { createOpenApiDocument } from '../src/openapi/openapi.js';
import { addFailedNotification, addTestAppointment } from '@bookly/db/testing';
import { png } from './images.js';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

type Role = 'owner' | 'admin' | 'staff';
type Caller = Role | 'outsider' | 'nobody';

let api: TestApi;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());

interface Team {
  id: string;
  users: Record<Role | 'outsider', TestUser>;
  memberIds: Record<Role, string>;
}

async function invite(team: { id: string }, by: TestUser, email: string, role: string) {
  const response = await api
    .call('post', `/businesses/${team.id}/invitations`, by.token)
    .send({ email, role });
  expect(response.status).toBe(201);
  const { id, url } = response.body as InvitationResponse;
  return { id, token: url.split('/').at(-1) };
}

const accept = (user: TestUser, token: unknown) =>
  api.call('post', '/invitations/accept', user.token).send({ token });

async function membersOf(id: string, user: TestUser) {
  const response = await api.call('get', `/businesses/${id}/members`, user.token);
  return (response.body as MemberListResponse).members;
}

/** A business with one person in each role, built through the API. */
async function newTeam(): Promise<Team> {
  const [owner, admin, staff, outsider] = await Promise.all([
    api.signUp(),
    api.signUp(),
    api.signUp(),
    api.signUp(),
  ]);
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Roles', timezone: 'UTC', currency: 'EUR' });
  const { id } = created.body as BusinessResponse;
  for (const [user, role] of [
    [admin, 'admin'],
    [staff, 'staff'],
  ] as const) {
    const { token } = await invite({ id }, owner, user.email, role);
    expect((await accept(user, token)).status).toBe(200);
  }
  const members = await membersOf(id, owner);
  const memberId = (role: Role) => members.find((member) => member.role === role)?.id ?? '';
  return {
    id,
    users: { owner, admin, staff, outsider },
    memberIds: { owner: memberId('owner'), admin: memberId('admin'), staff: memberId('staff') },
  };
}

const service = {
  ...{ name: 'Haircut', categoryId: null, description: null, durationMin: 45 },
  ...{ bufferBeforeMin: 0, bufferAfterMin: 5, priceMinor: 8500, currency: 'EUR' },
};

const person = { name: 'Maren', title: null, membershipId: null, serviceIds: [] };

/** The address of something new, which the owner adds. */
const added =
  (kind: 'services' | 'service-categories' | 'staff', suffix = '') =>
  async ({ id, users }: Team) => {
    const created = await api
      .call('post', `/businesses/${id}/${kind}`, users.owner.token)
      .send(kind === 'staff' ? person : service);
    expect(created.status).toBe(201);
    return `/${kind}/${(created.body as ServiceResponse).id}${suffix}`;
  };

const day = {
  ...{ startsOn: '2099-12-28', endsOn: '2099-12-28', reason: null },
  ...{ startMin: null, endMin: null },
};

/** Their own profile, which is the only one that people with the role staff may use. */
const own =
  (suffix: string, withTimeOff = false) =>
  async ({ id, users, memberIds }: Team) => {
    // A login belongs to one profile, so a shared team keeps the first one.
    const found = await api.call('get', `/businesses/${id}/staff/me`, users.staff.token);
    let { staff } = found.body as OwnStaffResponse;
    if (!staff) {
      const created = await api
        .call('post', `/businesses/${id}/staff`, users.owner.token)
        .send({ ...person, membershipId: memberIds.staff });
      expect(created.status).toBe(201);
      staff = created.body as StaffResponse;
    }
    const path = `/staff/${staff.id}`;
    if (!withTimeOff) return path + suffix;
    const requested = await api
      .call('post', `/businesses/${id}${path}/time-off`, users.staff.token)
      .send(day);
    expect(requested.status).toBe(201);
    const { id: timeOffId } = requested.body as TimeOffResponse;
    return suffix.startsWith('/time-off/')
      ? suffix.replace('*', timeOffId)
      : `${path}${suffix}/${timeOffId}`;
  };

const holiday = async ({ id, users }: Team) => {
  const created = await api.call('post', `/businesses/${id}/holidays`, users.owner.token).send(day);
  return `/holidays/${(created.body as HolidayResponse).id}`;
};

/** An appointment of their own that has started, in 2020 so that it never overlaps. */
const appointment =
  (suffix: string, status: 'confirmed' | 'no_show' = 'confirmed') =>
  async (team: Team) => {
    const staffId = (await own('')(team)).split('/').at(-1) ?? '';
    const startsAt = new Date(Date.UTC(2020, 0, 1) + appointments++ * 3_600_000);
    const endsAt = new Date(startsAt.getTime() + 1_800_000);
    const input = { tenantId: team.id, staffId, status, startsAt, endsAt };
    return `/appointments/${(await addTestAppointment(api.db, input)).id}${suffix}`;
  };
let appointments = 0;

/** Someone whose appointments are all over. */
const customer =
  (suffix = '') =>
  async ({ id: tenantId }: Team) => {
    const { id } = await api.db.withTenant(tenantId, (tx) =>
      tx.customer.create({ data: { tenantId, name: 'Freja' } }),
    );
    return `/customers/${id}${suffix}`;
  };

const failedEmail = (suffix: string) => async (team: Team) => {
  const appointmentId = (await appointment('')(team)).split('/').at(-1) ?? '';
  const { id } = await addFailedNotification(api.db, { tenantId: team.id, appointmentId });
  return `/notifications/${id}${suffix}`;
};

const someTime = { date: '2099-12-28', startMin: 600, isOutsideAccepted: true };
const staffIdOf = async (team: Team) => (await own('')(team)).split('/').at(-1);

/** A service that they offer themselves. */
async function offered(team: Team) {
  const [staffId, path] = [await staffIdOf(team), await added('services')(team)];
  const serviceId = path.split('/').at(-1);
  const input = { ...person, membershipId: team.memberIds.staff, serviceIds: [serviceId] };
  const saved = await api
    .call('patch', `/businesses/${team.id}/staff/${staffId}`, team.users.owner.token)
    .send(input);
  expect(saved.status).toBe(200);
  return { staffId, serviceId };
}

/**
 * Every route of a business and what each role gets. A route that is not listed
 * fails the test below, so nobody can add one without deciding who may use it.
 * Outsiders always get 404 and people without a login 401.
 */
const access: Record<
  string,
  Record<Role, number> & {
    path?: (team: Team) => Promise<string> | string;
    body?: object | ((team: Team) => Promise<object>);
    file?: Buffer;
  }
> = {
  'GET /members': { owner: 200, admin: 200, staff: 403 },
  'PATCH /members/{memberId}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: ({ memberIds }) => `/members/${memberIds.staff}`,
    body: { role: 'admin' },
  },
  'DELETE /members/{memberId}': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: ({ memberIds }) => `/members/${memberIds.staff}`,
  },
  'GET /profile': { owner: 200, admin: 200, staff: 403 },
  'PATCH /profile': {
    ...{ owner: 200, admin: 200, staff: 403 },
    body: {
      ...{ name: 'Roles', slug: 'filled-in-below', timezone: 'UTC', currency: 'EUR' },
      ...{ accentColor: null, address: null, phone: null, contactEmail: null, country: null },
    },
  },
  'GET /setup': { owner: 200, admin: 200, staff: 403 },
  'PUT /published': { ...{ owner: 200, admin: 200, staff: 403 }, body: { isPublished: false } },
  'GET /booking-page': { owner: 200, admin: 200, staff: 403 },
  'GET /booking-page/availability': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: async (team) => {
      const serviceId = (await added('services')(team)).split('/').at(-1);
      return `/booking-page/availability?serviceId=${serviceId}&from=2099-12-28&to=2099-12-28`;
    },
  },
  'GET /calendar': {
    ...{ owner: 200, admin: 200, staff: 200 },
    path: () => '/calendar?from=2099-12-28&to=2099-12-28',
  },
  'POST /calendar/live-pass': { owner: 200, admin: 200, staff: 200 },
  'GET /appointments/choices': { owner: 200, admin: 200, staff: 200 },
  'GET /appointments/times': {
    ...{ owner: 200, admin: 200, staff: 200 },
    path: async (team) => {
      const { staffId, serviceId } = await offered(team);
      const days = 'from=2099-12-28&to=2099-12-28';
      return `/appointments/times?staffId=${staffId}&serviceId=${serviceId}&${days}`;
    },
  },
  'POST /appointments': {
    ...{ owner: 201, admin: 201, staff: 201 },
    body: async (team) => ({
      ...{
        ...(await offered(team)),
        ...someTime,
        customer: { name: 'Freja', email: null, phone: null },
      },
      ...{ price: { minor: 8500, currency: 'EUR' }, idempotencyKey: randomUUID() },
    }),
  },
  'POST /appointments/{appointmentId}/move': {
    ...{ owner: 204, admin: 204, staff: 204 },
    path: appointment('/move'),
    body: async (team) => ({ ...someTime, staffId: await staffIdOf(team) }),
  },
  'POST /appointments/{appointmentId}/cancel': {
    ...{ owner: 204, admin: 204, staff: 204 },
    path: appointment('/cancel'),
  },
  'POST /appointments/{appointmentId}/no-show': {
    ...{ owner: 204, admin: 204, staff: 204 },
    path: appointment('/no-show'),
  },
  'POST /appointments/{appointmentId}/undo-no-show': {
    ...{ owner: 204, admin: 204, staff: 204 },
    path: appointment('/undo-no-show', 'no_show'),
  },
  'POST /customers/search': {
    ...{ owner: 200, admin: 200, staff: 200 },
    body: { query: 'freja' },
  },
  'POST /customers/list': {
    ...{ owner: 200, admin: 200, staff: 403 },
    body: { query: '' },
  },
  'GET /customers/{customerId}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: customer(),
  },
  'PATCH /customers/{customerId}': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: customer(),
    body: { name: 'Freja Lund', email: null, phone: null },
  },
  'PUT /customers/{customerId}/notes': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: customer('/notes'),
    body: { notes: 'Likes tea' },
  },
  'GET /customers/{customerId}/export': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: customer('/export'),
  },
  'POST /customers/{customerId}/erase': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: customer('/erase'),
  },
  'GET /reminders': { owner: 200, admin: 200, staff: 403 },
  'PUT /reminders': {
    ...{ owner: 200, admin: 200, staff: 403 },
    body: { offsetsMin: [1440] },
  },
  'GET /notifications/failed': { owner: 200, admin: 200, staff: 403 },
  'POST /notifications/{notificationId}/retry': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: failedEmail('/retry'),
  },
  'POST /notifications/{notificationId}/dismiss': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: failedEmail('/dismiss'),
  },
  'GET /payments': { owner: 200, admin: 403, staff: 403 },
  // The owner may, and is then told that the country is missing.
  'POST /payments/onboarding': { owner: 409, admin: 403, staff: 403 },
  'POST /payments/check': { owner: 200, admin: 403, staff: 403 },
  'DELETE /payments': { owner: 200, admin: 403, staff: 403 },
  'GET /policies': { owner: 200, admin: 200, staff: 403 },
  'PUT /policies': {
    ...{ owner: 200, admin: 200, staff: 403 },
    body: {
      ...{ slotIntervalMin: 30, minNoticeMin: 0, maxDaysAhead: 30 },
      ...{ freeCancellationMin: 0, customersCanReschedule: false, keepsLatePayment: false },
    },
  },
  'PUT /images/{kind}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: () => '/images/logo',
    file: png(),
  },
  'DELETE /images/{kind}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: () => '/images/logo',
  },
  'GET /services': { owner: 200, admin: 200, staff: 403 },
  'POST /services': { ...{ owner: 201, admin: 201, staff: 403 }, body: service },
  'PATCH /services/{serviceId}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: added('services'),
    body: service,
  },
  'POST /services/{serviceId}/move': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('services', '/move'),
    body: { direction: 'up' },
  },
  'POST /services/{serviceId}/archive': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('services', '/archive'),
  },
  'POST /services/{serviceId}/restore': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('services', '/restore'),
  },
  'POST /service-categories': {
    ...{ owner: 201, admin: 201, staff: 403 },
    body: { name: 'Hair' },
  },
  'PATCH /service-categories/{categoryId}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: added('service-categories'),
    body: { name: 'Hair' },
  },
  'POST /service-categories/{categoryId}/move': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('service-categories', '/move'),
    body: { direction: 'up' },
  },
  'DELETE /service-categories/{categoryId}': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('service-categories'),
  },
  'GET /staff': { owner: 200, admin: 200, staff: 403 },
  'POST /staff': { ...{ owner: 201, admin: 201, staff: 403 }, body: person },
  'PATCH /staff/{staffId}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: added('staff'),
    body: person,
  },
  'PUT /staff/{staffId}/bookable': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: added('staff', '/bookable'),
    body: { bookable: false },
  },
  'PUT /staff/{staffId}/photo': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: added('staff', '/photo'),
    file: png(),
  },
  'DELETE /staff/{staffId}/photo': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: added('staff', '/photo'),
  },
  'POST /staff/{staffId}/move': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('staff', '/move'),
    body: { direction: 'up' },
  },
  'POST /staff/{staffId}/archive': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('staff', '/archive'),
  },
  'POST /staff/{staffId}/restore': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: added('staff', '/restore'),
  },
  'DELETE /staff/{staffId}': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: async (team) => {
      const path = await added('staff')(team);
      const { id, users } = team;
      await api.call('post', `/businesses/${id}${path}/archive`, users.owner.token);
      return path;
    },
  },
  'GET /staff/me': { owner: 200, admin: 200, staff: 200 },
  'GET /staff/{staffId}/schedule': {
    ...{ owner: 200, admin: 200, staff: 200 },
    path: own('/schedule'),
  },
  'PUT /staff/{staffId}/hours': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: own('/hours'),
    body: { hours: [] },
  },
  'PUT /staff/{staffId}/overrides/{date}': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: own('/overrides/2099-12-28'),
    body: { shifts: [] },
  },
  'DELETE /staff/{staffId}/overrides/{date}': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: own('/overrides/2099-12-28'),
  },
  'POST /staff/{staffId}/time-off': {
    ...{ owner: 201, admin: 201, staff: 201 },
    path: own('/time-off'),
    body: day,
  },
  'PATCH /staff/{staffId}/time-off/{timeOffId}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: own('/time-off', true),
    body: day,
  },
  'DELETE /staff/{staffId}/time-off/{timeOffId}': {
    ...{ owner: 204, admin: 204, staff: 204 },
    path: own('/time-off', true),
  },
  'GET /time-off/requests': { owner: 200, admin: 200, staff: 403 },
  'POST /time-off/{timeOffId}/approve': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: own('/time-off/*/approve', true),
  },
  'POST /time-off/{timeOffId}/decline': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: own('/time-off/*/decline', true),
  },
  'GET /holidays': { owner: 200, admin: 200, staff: 403 },
  'POST /holidays': { ...{ owner: 201, admin: 201, staff: 403 }, body: day },
  'PATCH /holidays/{holidayId}': {
    ...{ owner: 200, admin: 200, staff: 403 },
    path: holiday,
    body: day,
  },
  'DELETE /holidays/{holidayId}': { ...{ owner: 204, admin: 204, staff: 403 }, path: holiday },
  // The only owner may use it, and is then told why it does not work.
  'POST /leave': { owner: 409, admin: 204, staff: 204 },
  'GET /invitations': { owner: 200, admin: 200, staff: 403 },
  'POST /invitations': {
    ...{ owner: 201, admin: 201, staff: 403 },
    body: { email: 'someone@bookly.test', role: 'staff' },
  },
  'DELETE /invitations/{invitationId}': {
    ...{ owner: 204, admin: 204, staff: 403 },
    path: async (team) =>
      `/invitations/${(await invite(team, team.users.owner, 'x@bookly.test', 'staff')).id}`,
  },
};

describe('access', () => {
  // For calls that are refused: they change nothing, and a new team takes a while.
  let refused: Promise<Team> | undefined;
  const teamFor = (status: number) =>
    [401, 403, 404].includes(status) ? (refused ??= newTeam()) : newTeam();

  it('is decided for every route of a business', () => {
    const prefix = '/businesses/{tenantId}';
    const routes = Object.entries(createOpenApiDocument(api.app).paths)
      .filter(([path]) => path.startsWith(prefix))
      .flatMap(([path, methods]) =>
        Object.keys(methods).map(
          (method) => `${method.toUpperCase()} ${path.slice(prefix.length)}`,
        ),
      );
    expect(routes.sort()).toEqual(Object.keys(access).sort());
  });

  it.each(
    Object.entries(access).flatMap(([route, expected]) =>
      (['owner', 'admin', 'staff', 'outsider', 'nobody'] as const).map((caller) => ({
        route,
        caller,
        status: { ...expected, outsider: 404, nobody: 401 }[caller],
      })),
    ),
  )('$route answers $status to $caller', async ({ route, caller, status }) => {
    const team = await teamFor(status);
    const [method = '', fixedPath] = route.split(' ');
    const { path, body: given, file } = access[route] ?? {};
    const body = typeof given === 'function' ? await given(team) : given;
    const address = `/businesses/${team.id}${path ? await path(team) : fixedPath}`;
    const token = tokenFor(team, caller);

    const call = api.call(method.toLowerCase() as HttpMethod, address, token);
    if (file) void call.attach('file', file, 'logo.png');
    // Its own slug, because only one business can have it.
    const input = body && 'slug' in body ? { ...body, slug: `roles-${team.id}` } : body;
    const response = await (input ? call.send(input) : call);
    expect(response.status).toBe(status);
    // The test database forgets the business, but not the storage its files.
    if (file) await api.call('delete', address, team.users.owner.token);
  });
});

function tokenFor(team: Team, caller: Caller): string | undefined {
  return caller === 'nobody' ? undefined : team.users[caller].token;
}

describe('managing the team', () => {
  it('shows the team without internal details', async () => {
    const { id, users } = await newTeam();
    const members = await membersOf(id, users.admin);
    expect(members.map(({ email, role, isYou }) => ({ email, role, isYou }))).toEqual([
      { email: users.owner.email, role: 'owner', isYou: false },
      { email: users.admin.email, role: 'admin', isYou: true },
      { email: users.staff.email, role: 'staff', isYou: false },
    ]);
    expect(Object.keys(members[0] ?? {}).sort()).toEqual([
      'email',
      'id',
      'isYou',
      'joinedAt',
      'role',
    ]);
  });

  it('ends access at once, although the login is still valid', async () => {
    const { id, users, memberIds } = await newTeam();
    const list = () => api.call('get', `/businesses/${id}/members`, users.admin.token);
    expect((await list()).status).toBe(200);

    await api
      .call('patch', `/businesses/${id}/members/${memberIds.admin}`, users.owner.token)
      .send({ role: 'staff' });
    expect((await list()).status).toBe(403);

    await api.call('delete', `/businesses/${id}/members/${memberIds.admin}`, users.owner.token);
    expect((await list()).status).toBe(404);
    expect((await api.call('get', '/me', users.admin.token)).body).toMatchObject({
      businesses: [],
    });
  });

  it('hands over ownership', async () => {
    const { id, users, memberIds } = await newTeam();
    const leave = () => api.call('post', `/businesses/${id}/leave`, users.owner.token);
    expect((await leave()).body).toMatchObject({ code: 'LAST_OWNER' });

    const promoted = await api
      .call('patch', `/businesses/${id}/members/${memberIds.admin}`, users.owner.token)
      .send({ role: 'owner' });
    expect(promoted.body).toMatchObject({ id: memberIds.admin, role: 'owner', isYou: false });
    expect((await leave()).status).toBe(204);
    expect((await membersOf(id, users.admin)).map(({ role }) => role)).toEqual(['owner', 'staff']);
  });

  it('does not let an admin touch owners', async () => {
    const { id, users, memberIds } = await newTeam();
    const change = (memberId: string, role: string) =>
      api.call('patch', `/businesses/${id}/members/${memberId}`, users.admin.token).send({ role });
    expect((await change(memberIds.admin, 'owner')).status).toBe(403);
    expect((await change(memberIds.owner, 'staff')).status).toBe(403);
    const path = `/businesses/${id}/members/${memberIds.owner}`;
    expect((await api.call('delete', path, users.admin.token)).status).toBe(403);
  });

  it('answers invalid and unknown input', async () => {
    const { id, users, memberIds } = await newTeam();
    const { token } = users.owner;
    const members = `/businesses/${id}/members`;
    const invitations = `/businesses/${id}/invitations`;

    const badRole = await api
      .call('patch', `${members}/${memberIds.staff}`, token)
      .send({ role: 'boss' });
    expect(badRole.status).toBe(400);
    for (const path of [`${members}/x`, `${invitations}/x`]) {
      expect((await api.call('delete', path, token)).status).toBe(400);
    }
    const noMember = await api.call('delete', `${members}/${randomUUID()}`, token);
    expect(noMember.status).toBe(404);
    expect(noMember.body).toMatchObject({ code: 'MEMBER_NOT_FOUND' });
    const noInvitation = await api.call('delete', `${invitations}/${randomUUID()}`, token);
    expect(noInvitation.status).toBe(404);
    expect(noInvitation.body).toMatchObject({ code: 'INVITATION_NOT_FOUND' });
  });
});

describe('open invitations', () => {
  it('are listed without the link, and stop working when cancelled', async () => {
    const team = await newTeam();
    const { owner, outsider } = team.users;
    const invitation = await invite(team, owner, outsider.email, 'staff');

    const list = await api.call('get', `/businesses/${team.id}/invitations`, owner.token);
    expect(list.body).toMatchObject({
      invitations: [{ id: invitation.id, email: outsider.email, isExpired: false }],
    });
    expect(JSON.stringify(list.body)).not.toMatch(/token|url|hash/i);

    const path = `/businesses/${team.id}/invitations/${invitation.id}`;
    const cancelled = await api.call('delete', path, owner.token);
    expect(cancelled.status).toBe(204);
    expect(cancelled.body).toEqual({});
    expect((await accept(outsider, invitation.token)).status).toBe(404);
  });

  it('of another business cannot be cancelled', async () => {
    const [team, other] = [await newTeam(), await newTeam()];
    const { id } = await invite(other, other.users.owner, 'x@bookly.test', 'staff');
    const path = `/businesses/${team.id}/invitations/${id}`;
    expect((await api.call('delete', path, team.users.owner.token)).status).toBe(404);
  });
});
