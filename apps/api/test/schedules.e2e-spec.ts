import { randomUUID } from 'node:crypto';
import {
  dateIn,
  type BusinessResponse,
  type ErrorResponse,
  type HolidayResponse,
  type InvitationResponse,
  type MemberListResponse,
  type OwnStaffResponse,
  type ScheduleResponse,
  type StaffListResponse,
  type StaffResponse,
  type TimeOffRequestListResponse,
  type TimeOffResponse,
} from '@bookly/shared';
import { addTestAppointment } from '@bookly/db/testing';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
let maren: TestUser;
beforeAll(async () => {
  api = await startApi();
  [owner, maren] = [await api.signUp(), await api.signUp()];
});
afterAll(() => api.stop());

const off = {
  ...{ startsOn: '2099-12-28', endsOn: '2099-12-30', reason: 'Holiday' },
  ...({ startMin: null, endMin: null } as { startMin: number | null; endMin: number | null }),
};
const shift = (startMin: number, endMin: number) => ({ startMin, endMin });
const monday = (startMin: number, endMin: number) => ({ weekday: 1, startMin, endMin });

/** A business with Maren, who signs in, and Soren, who does not. */
async function newBusiness({ timezone = 'Europe/Copenhagen' } = {}) {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Schedules', timezone, currency: 'EUR' });
  const { id } = created.body as BusinessResponse;
  const sendAs = (user: TestUser) => (method: HttpMethod, path: string, body?: object) => {
    const call = api.call(method, `/businesses/${id}${path}`, user.token);
    return body ? call.send(body) : call;
  };
  const send = sendAs(owner);
  const invited = await send('post', '/invitations', { email: maren.email, role: 'staff' });
  const token = (invited.body as InvitationResponse).url.split('/').at(-1);
  await api.call('post', '/invitations/accept', maren.token).send({ token });
  const { members } = (await send('get', '/members')).body as MemberListResponse;
  const membershipId = members.find(({ email }) => email === maren.email)?.id;
  const add = async (name: string, login: string | null = null) => {
    const input = { name, title: null, membershipId: login, serviceIds: [] };
    return ((await send('post', '/staff', input)).body as StaffResponse).id;
  };
  const [marenId, sorenId] = [await add('Maren', membershipId), await add('Soren')];
  return {
    ...{ id, send, marenId, sorenId },
    sendAsMaren: sendAs(maren),
    schedule: async (staffId = marenId) => {
      const response = await send('get', `/staff/${staffId}/schedule`);
      expect(response.status).toBe(200);
      return response.body as ScheduleResponse;
    },
    requests: async () =>
      ((await send('get', '/time-off/requests')).body as TimeOffRequestListResponse).requests,
    audit: async () =>
      api.db.withTenant(id, (tx) =>
        tx.auditLogEntry.findMany({ orderBy: { createdAt: 'asc' }, where: { tenantId: id } }),
      ),
  };
}
type Business = Awaited<ReturnType<typeof newBusiness>>;

/** Maren asks for time off. */
async function request({ sendAsMaren, marenId }: Business, input: object = {}) {
  const response = await sendAsMaren('post', `/staff/${marenId}/time-off`, { ...off, ...input });
  expect(response.status).toBe(201);
  return response.body as TimeOffResponse;
}

describe('weekly hours', () => {
  it('start with Monday to Friday and can be replaced, with breaks', async () => {
    const { send, marenId, sorenId, schedule } = await newBusiness();
    expect(await schedule()).toEqual({
      hours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, ...shift(540, 1020) })),
      ...{ overrides: [], timeOff: [], holidays: [] },
    });
    const path = `/staff/${marenId}/hours`;
    const hours = [{ weekday: 7, ...shift(1200, 1440) }, monday(795, 1080), monday(540, 750)];
    expect((await send('put', path, { hours })).status).toBe(204);
    expect((await schedule()).hours).toEqual([hours[2], hours[1], hours[0]]);
    expect((await schedule(sorenId)).hours).toHaveLength(5);

    expect((await send('put', path, { hours: [] })).status).toBe(204);
    expect((await schedule()).hours).toEqual([]);
    const { staff } = (await send('get', '/staff')).body as StaffListResponse;
    expect(staff.map(({ hasHours }) => hasHours)).toEqual([false, true]);
  });

  it.each([
    ['a break that ends before it starts', [monday(540, 810), monday(780, 1080)]],
    ['times that touch', [monday(540, 720), monday(720, 1080)]],
    ['the same time twice', [monday(540, 720), monday(540, 720)]],
    ['an end before the start', [monday(600, 540)]],
    ['a time past midnight', [monday(1200, 1500)]],
    ['half a minute', [monday(540.5, 600)]],
    ['weekday 0', [{ ...monday(540, 600), weekday: 0 }]],
    ['no list', undefined],
  ])('refuse %s and stay as they were', async (_name, hours) => {
    const { send, marenId, schedule } = await newBusiness();
    const before = await schedule();
    const response = await send('put', `/staff/${marenId}/hours`, { hours });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'INVALID_INPUT' });
    expect(await schedule()).toEqual(before);
  });

  it('stay whole when two people save at the same moment', async () => {
    const { send, marenId, schedule } = await newBusiness();
    const versions = [[monday(540, 600), monday(660, 720)], [monday(570, 630)]];
    const answers = await Promise.all(
      versions.map((hours) => send('put', `/staff/${marenId}/hours`, { hours })),
    );
    expect(answers.map(({ status }) => status)).toEqual([204, 204]);
    expect(versions).toContainEqual((await schedule()).hours);
  });
});

describe('overrides', () => {
  it('replace each other, close a day and can be removed', async () => {
    const { send, marenId, schedule } = await newBusiness();
    const path = `/staff/${marenId}/overrides/2099-12-24`;
    const shifts = [shift(540, 720), shift(780, 900)];
    expect((await send('put', path, { shifts })).status).toBe(204);
    expect((await schedule()).overrides).toEqual([{ date: '2099-12-24', shifts }]);
    for (const again of [[], []]) await send('put', path, { shifts: again });
    expect((await schedule()).overrides).toEqual([{ date: '2099-12-24', shifts: [] }]);
    for (const time of ['first', 'second']) {
      expect([time, (await send('delete', path)).status]).toEqual([time, 204]);
    }
    expect((await schedule()).overrides).toEqual([]);
  });

  it.each([
    ['24-12-2099', [], 400],
    ['2099-02-30', [], 400],
    ['0000-01-01', [], 400],
    ['2099-12-24', [shift(600, 540)], 400],
    ['2099-12-24', [shift(540, 700), shift(600, 800)], 400],
    ['2020-12-24', [], 422],
  ])('refuse %s with %j', async (date, shifts, status) => {
    const { send, marenId, schedule } = await newBusiness();
    const response = await send('put', `/staff/${marenId}/overrides/${date}`, { shifts });
    expect(response.status).toBe(status);
    expect((await schedule()).overrides).toEqual([]);
  });
});

describe('time off', () => {
  it('counts at once when an owner adds it, and can be changed and removed', async () => {
    const { send, marenId, schedule } = await newBusiness();
    const added = await send('post', `/staff/${marenId}/time-off`, off);
    expect(added.status).toBe(201);
    const { id } = added.body as TimeOffResponse;
    expect(added.body).toEqual({ id, ...off, status: 'approved' });
    const change = { ...off, endsOn: off.startsOn, ...shift(840, 960), reason: ' ' };
    const changed = await send('patch', `/staff/${marenId}/time-off/${id}`, change);
    expect(changed.body).toEqual({ id, ...change, reason: null, status: 'approved' });
    expect((await schedule()).timeOff).toEqual([changed.body]);
    expect((await send('delete', `/staff/${marenId}/time-off/${id}`)).status).toBe(204);
    expect((await schedule()).timeOff).toEqual([]);
  });

  it.each([
    ['a last day before the first', { endsOn: '2099-12-27' }, 'endsOn'],
    ['only a start', { startMin: 540 }, 'endMin'],
    ['hours on several days', shift(540, 600), 'startMin'],
    ['an end before the start', { endsOn: off.startsOn, ...shift(600, 540) }, 'endMin'],
    ['a long reason', { reason: 'x'.repeat(201) }, 'reason'],
    ['a date with a time', { endsOn: '2099-12-30T00:00:00Z' }, 'endsOn'],
  ])('refuses %s', async (_name, change, field) => {
    const { send, marenId } = await newBusiness();
    for (const path of [`/staff/${marenId}/time-off`, '/holidays']) {
      const response = await send('post', path, { ...off, ...change });
      expect(response.status).toBe(400);
      expect((response.body as { issues: string[] }).issues[0]).toMatch(new RegExp(`^${field}`));
    }
  });

  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])(
    'is over when the day is over in %s',
    async (timezone) => {
      const { send, marenId, schedule } = await newBusiness({ timezone });
      const now = Date.now();
      const today = dateIn(timezone, new Date(now));
      const yesterday = dateIn(timezone, new Date(now - 86_400_000));
      const add = (endsOn: string) =>
        send('post', `/staff/${marenId}/time-off`, { ...off, startsOn: '2026-01-01', endsOn });
      const late = await add(yesterday);
      expect(late.status).toBe(422);
      expect(late.body).toMatchObject({ code: 'DATE_IN_PAST' });
      expect((await add(today)).status).toBe(201);
      expect((await schedule()).timeOff).toHaveLength(1);
    },
  );
});

describe('someone with the role staff', () => {
  it('finds their own profile, and an owner without one gets none', async () => {
    const { send, sendAsMaren, marenId } = await newBusiness();
    const mine = (await sendAsMaren('get', '/staff/me')).body as OwnStaffResponse;
    expect(mine.staff).toMatchObject({ id: marenId, name: 'Maren' });
    expect((await send('get', '/staff/me')).body).toEqual({ staff: null });
  });

  it('asks for time off, which an owner approves or declines', async () => {
    const business = await newBusiness();
    const { send, schedule, requests, marenId } = business;
    const [first, second] = [await request(business), await request(business)];
    expect(first.status).toBe('pending');
    const { id, ...dates } = first;
    expect((await requests()).find((item) => item.id === id)).toEqual({
      ...{ id, ...dates, status: undefined },
      ...{ staffId: marenId, staffName: 'Maren' },
    });
    for (const time of ['first', 'second']) {
      const { status } = await send('post', `/time-off/${first.id}/approve`);
      expect([time, status]).toEqual([time, 204]);
    }
    expect((await send('post', `/time-off/${second.id}/decline`)).status).toBe(204);
    const changedMind = await send('post', `/time-off/${second.id}/approve`);
    expect(changedMind.status).toBe(409);
    expect(changedMind.body).toMatchObject({ code: 'TIME_OFF_DECIDED' });
    expect(await requests()).toEqual([]);
    const statuses = new Map((await schedule()).timeOff.map((item) => [item.id, item.status]));
    expect(statuses.get(first.id)).toBe('approved');
    expect(statuses.get(second.id)).toBe('declined');
  });

  it('cannot approve it, also not by sending a status', async () => {
    const business = await newBusiness();
    const { sendAsMaren, marenId } = business;
    const sneaky = await request(business, { status: 'approved' });
    expect(sneaky.status).toBe('pending');
    const answers = [
      await sendAsMaren('post', `/time-off/${sneaky.id}/approve`),
      await sendAsMaren('patch', `/staff/${marenId}/time-off/${sneaky.id}`, off),
    ];
    expect(answers.map(({ status }) => status)).toEqual([403, 403]);
    expect((await business.schedule()).timeOff[0]?.status).toBe('pending');
  });

  it('takes back what is not approved, and nothing else', async () => {
    const business = await newBusiness();
    const { send, sendAsMaren, marenId } = business;
    const remove = (id: string) => sendAsMaren('delete', `/staff/${marenId}/time-off/${id}`);
    const [open, declined, approved] = [
      await request(business),
      await request(business),
      await request(business),
    ];
    await send('post', `/time-off/${declined.id}/decline`);
    await send('post', `/time-off/${approved.id}/approve`);
    expect((await remove(open.id)).status).toBe(204);
    expect((await remove(declined.id)).status).toBe(204);
    const refused = await remove(approved.id);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'TIME_OFF_DECIDED' });
    expect((await business.schedule()).timeOff.map(({ id }) => id)).toEqual([approved.id]);
  });

  it('gets the same answer for a colleague and for nobody', async () => {
    const { send, sendAsMaren, sorenId, marenId, schedule } = await newBusiness();
    const added = await send('post', `/staff/${sorenId}/time-off`, off);
    const { id } = added.body as TimeOffResponse;
    for (const staffId of [sorenId, randomUUID()]) {
      const answers = [
        await sendAsMaren('get', `/staff/${staffId}/schedule`),
        await sendAsMaren('post', `/staff/${staffId}/time-off`, off),
        await sendAsMaren('delete', `/staff/${staffId}/time-off/${id}`),
      ];
      for (const { status, body } of answers) {
        expect(status).toBe(403);
        expect(body).toMatchObject({ code: 'ROLE_NOT_ALLOWED' });
      }
    }
    // Nor through their own address.
    const trick = await sendAsMaren('delete', `/staff/${marenId}/time-off/${id}`);
    expect(trick.status).toBe(404);
    expect((await schedule(sorenId)).timeOff).toHaveLength(1);
  });

  it('loses access as soon as the login is disconnected', async () => {
    const { send, sendAsMaren, marenId } = await newBusiness();
    await send('post', `/staff/${marenId}/archive`);
    expect((await sendAsMaren('get', `/staff/${marenId}/schedule`)).status).toBe(403);
    expect((await sendAsMaren('get', '/staff/me')).body).toEqual({ staff: null });
  });

  it('either takes a request back or gets it approved, never both', async () => {
    const business = await newBusiness();
    const { send, sendAsMaren, marenId, schedule } = business;
    for (let round = 0; round < 8; round++) {
      const { id } = await request(business);
      const [approved, removed] = await Promise.all([
        send('post', `/time-off/${id}/approve`),
        sendAsMaren('delete', `/staff/${marenId}/time-off/${id}`),
      ]);
      const left = (await schedule()).timeOff.find((item) => item.id === id);
      if (approved.status === 204) {
        expect([removed.status, left?.status]).toEqual([409, 'approved']);
      } else {
        expect([approved.status, removed.status, left]).toEqual([404, 204, undefined]);
      }
    }
  });
});

describe('holidays', () => {
  it('are for everyone, and are not time off of a person', async () => {
    const { send, sendAsMaren, marenId, schedule } = await newBusiness();
    const added = await send('post', '/holidays', off);
    const { id } = added.body as HolidayResponse;
    expect(added.body).toEqual({ id, ...off });
    const own = (await sendAsMaren('get', `/staff/${marenId}/schedule`)).body as ScheduleResponse;
    expect(own.holidays).toEqual([added.body]);
    const changed = await send('patch', `/holidays/${id}`, { ...off, reason: 'Christmas' });
    expect(changed.body).toEqual({ id, ...off, reason: 'Christmas' });
    expect((await send('get', '/holidays')).body).toEqual({ holidays: [changed.body] });

    const mixedUp = [
      await send('patch', `/staff/${marenId}/time-off/${id}`, off),
      await send('delete', `/staff/${marenId}/time-off/${id}`),
      await send('post', `/time-off/${id}/decline`),
    ];
    expect(mixedUp.map(({ status }) => status)).toEqual([404, 404, 404]);
    expect((await send('delete', `/holidays/${id}`)).status).toBe(204);
    expect((await schedule()).holidays).toEqual([]);
  });

  it('refuse the time off of a person', async () => {
    const business = await newBusiness();
    const { id } = await request(business);
    expect((await business.send('patch', `/holidays/${id}`, off)).status).toBe(404);
    expect((await business.send('delete', `/holidays/${id}`)).status).toBe(404);
  });
});

describe('appointments that would be outside', () => {
  const booked = { startsAt: new Date('2099-12-28T09:00Z'), endsAt: new Date('2099-12-28T10:00Z') };
  const day = { startsOn: '2099-12-28', endsOn: '2099-12-28' };

  it('are listed by every change, which saves nothing until they are accepted', async () => {
    const business = await newBusiness();
    const { id: tenantId, send, marenId, schedule } = business;
    await addTestAppointment(api.db, { tenantId, staffId: marenId, ...booked });
    const asked = await request(business, day);
    const free = { shifts: [shift(600, 660)] };
    const staff = `/staff/${marenId}`;
    const late = { ...off, ...day, ...shift(900, 960) };
    const added = await send('post', `${staff}/time-off`, late);
    const holiday = await send('post', '/holidays', late);
    const idOf = (response: { body: unknown }) => (response.body as { id: string }).id;
    const before = await schedule();
    const changes: [HttpMethod, string, object?][] = [
      ['put', `${staff}/hours`, { hours: [] }],
      ['put', `${staff}/overrides/2099-12-28`, { shifts: [] }],
      ['post', `${staff}/time-off`, { ...off, ...day }],
      ['patch', `${staff}/time-off/${idOf(added)}`, { ...off, ...day }],
      ['post', `/time-off/${asked.id}/approve`],
      ['post', '/holidays', { ...off, ...day }],
      ['patch', `/holidays/${idOf(holiday)}`, { ...off, ...day }],
    ];
    const keys = new Set<string>();
    for (const [method, path, body] of changes) {
      const response = await send(method, path, body);
      expect(response.status).toBe(409);
      const { overlaps, code } = response.body as ErrorResponse;
      expect(code).toBe('OVERLAPS_APPOINTMENTS');
      expect(overlaps).toMatchObject({ count: 1, first: [{ customer: 'Freja', staff: 'Maren' }] });
      keys.add(overlaps?.key ?? '');
    }
    expect(await schedule()).toEqual(before);

    // Going back to the weekly hours, which are shorter that day.
    const longer = await send('put', `${staff}/overrides/2099-12-28`, free);
    expect(longer.status).toBe(204);
    const [key = ''] = keys;
    expect(keys.size).toBe(1);
    const saved = await send('put', `${staff}/hours?overlaps=${key}`, { hours: [] });
    expect(saved.status).toBe(204);
    const removal = `${staff}/overrides/2099-12-28`;
    expect((await send('delete', removal)).status).toBe(409);
    expect((await send('delete', `${removal}?overlaps=${key}`)).status).toBe(204);
  });

  it('are not shown to people who ask for time off', async () => {
    const business = await newBusiness();
    const { id: tenantId, marenId } = business;
    await addTestAppointment(api.db, { tenantId, staffId: marenId, ...booked });
    expect(await request(business, day)).toMatchObject({ status: 'pending' });
  });
});

it('finds nothing in another business', async () => {
  const [business, other] = [await newBusiness(), await newBusiness()];
  const { id } = await request(other);
  const { id: holidayId } = (await other.send('post', '/holidays', off)).body as HolidayResponse;
  const { send } = business;
  const answers = [
    await send('get', `/staff/${other.marenId}/schedule`),
    await send('put', `/staff/${other.marenId}/hours`, { hours: [] }),
    await send('put', `/staff/${other.marenId}/overrides/2099-12-24`, { shifts: [] }),
    await send('delete', `/staff/${other.marenId}/overrides/2099-12-24`),
    await send('post', `/staff/${other.marenId}/time-off`, off),
    await send('patch', `/staff/${other.marenId}/time-off/${id}`, off),
    await send('delete', `/staff/${business.marenId}/time-off/${id}`),
    await send('post', `/time-off/${id}/approve`),
    await send('patch', `/holidays/${holidayId}`, off),
    await send('delete', `/holidays/${holidayId}`),
  ];
  expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 404));
  expect(await other.schedule()).toMatchObject({
    ...{ hours: { length: 5 }, overrides: [], timeOff: [{ status: 'pending' }] },
  });
});

it('writes down who changed what, but no reasons', async () => {
  const business = await newBusiness();
  const { send, marenId, audit } = business;
  await send('put', `/staff/${marenId}/hours`, { hours: [] });
  await send('put', `/staff/${marenId}/overrides/2099-12-24`, { shifts: [] });
  const { id } = await request(business, { reason: 'Private reason' });
  await send('post', `/time-off/${id}/approve`);
  await send('post', '/holidays', { ...off, reason: 'Private reason' });
  const entries = await audit();
  expect(entries.slice(-5).map(({ action }) => action)).toEqual([
    ...['staff.hours_changed', 'staff.override_saved'],
    ...['time_off.requested', 'time_off.approved', 'holiday.added'],
  ]);
  expect(entries.at(-3)?.actor).toBe(`user:${maren.id}`);
  expect(JSON.stringify(entries)).not.toContain('Private');
});
