import { randomUUID } from 'node:crypto';
import { addTestAppointment } from '@bookly/db/testing';
import type {
  BusinessResponse,
  InvitationResponse,
  MemberListResponse,
  ServiceResponse,
  StaffListResponse,
  StaffResponse,
} from '@bookly/shared';
import { FilesService } from '../src/files/files.service.js';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';
import { png } from './images.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());
afterEach(() => vi.restoreAllMocks());

const maren = { name: 'Maren', title: null, membershipId: null, serviceIds: [] as string[] };

async function newBusiness() {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Staff', timezone: 'Europe/Copenhagen', currency: 'EUR' });
  const { id } = created.body as BusinessResponse;
  const send = (method: HttpMethod, path: string, body?: object) => {
    const call = api.call(method, `/businesses/${id}${path}`, owner.token);
    return body ? call.send(body) : call;
  };
  const list = async () => ((await send('get', '/staff')).body as StaffListResponse).staff;
  const members = async () => ((await send('get', '/members')).body as MemberListResponse).members;
  return {
    id,
    send,
    list,
    members,
    add: async (input: object = {}) => {
      const response = await send('post', '/staff', { ...maren, ...input });
      expect(response.status).toBe(201);
      return response.body as StaffResponse;
    },
    addService: async (input: object = {}) => {
      const response = await send('post', '/services', { ...service, ...input });
      expect(response.status).toBe(201);
      return (response.body as ServiceResponse).id;
    },
    names: async () =>
      (await list())
        .filter(({ active }) => active)
        .map(({ name }) => name)
        .join(),
    servicesOf: async (staffId: string) =>
      (await list()).find((person) => person.id === staffId)?.serviceIds.toSorted(),
    upload: (staffId: string, file: Buffer) =>
      api
        .call('put', `/businesses/${id}/staff/${staffId}/photo`, owner.token)
        .attach('file', file, 'x.png'),
    actions: async () => {
      const entries = await api.db.withTenant(id, (tx) =>
        tx.auditLogEntry.findMany({
          where: { action: { startsWith: 'staff.' } },
          orderBy: { createdAt: 'asc' },
        }),
      );
      return entries.map(({ action, data }) => ({ action, data }));
    },
  };
}

const service = {
  ...{ name: 'Haircut', categoryId: null, description: null, durationMin: 45 },
  ...{ bufferBeforeMin: 0, bufferAfterMin: 0, priceMinor: 8500, currency: 'EUR' },
};

describe('staff', () => {
  it('starts empty, and people can be added and changed', async () => {
    const business = await newBusiness();
    expect(await business.list()).toEqual([]);
    const person = await business.add({ name: ' Maren ', title: ' ' });
    expect(person).toEqual({
      ...{ ...maren, id: person.id, photoUrl: null },
      ...{ bookable: true, active: true, hasHours: true, hasAppointments: false },
    });

    const [login] = await business.members();
    const haircut = await business.addService();
    const changes = {
      ...{ name: 'Maren Lindholm', title: 'Senior stylist' },
      ...{ membershipId: login?.id, serviceIds: [haircut] },
    };
    const changed = await business.send('patch', `/staff/${person.id}`, changes);
    expect(changed.status).toBe(200);
    expect(changed.body).toEqual({ ...person, ...changes });
    expect(await business.list()).toEqual([changed.body]);

    // Saving without a change is not worth an entry.
    await business.send('patch', `/staff/${person.id}`, changes);
    expect(await business.actions()).toEqual([
      { action: 'staff.created', data: {} },
      { action: 'staff.changed', data: { fields: ['name', 'title', 'membershipId', 'services'] } },
    ]);
  });

  it.each([
    ['name', ' '],
    ['name', 'x'.repeat(101)],
    ['title', 'x'.repeat(101)],
    ['membershipId', 'me'],
    ['serviceIds', ['haircut']],
    ['serviceIds', undefined],
  ])('refuses %s %j', async (field, value) => {
    const business = await newBusiness();
    const { id } = await business.add();
    for (const [method, path] of [
      ['post', '/staff'],
      ['patch', `/staff/${id}`],
    ] as const) {
      const response = await business.send(method, path, { ...maren, [field]: value });
      expect(response.status).toBe(400);
      expect((response.body as { issues: string[] }).issues[0]).toMatch(new RegExp(`^${field}`));
    }
  });

  it('can be taken off online booking', async () => {
    const business = await newBusiness();
    const { id } = await business.add();
    const path = `/staff/${id}/bookable`;
    expect((await business.send('put', path, { bookable: false })).body).toMatchObject({
      bookable: false,
    });
    // Editing the rest does not switch it on again.
    await business.send('patch', `/staff/${id}`, { ...maren, name: 'M' });
    expect((await business.list())[0]).toMatchObject({ name: 'M', bookable: false });
    expect((await business.send('put', path, { bookable: 'yes' })).status).toBe(400);
  });

  it('moves past each other, but not past the ends or archived people', async () => {
    const business = await newBusiness();
    const a = await business.add({ name: 'a' });
    const b = await business.add({ name: 'b' });
    const c = await business.add({ name: 'c' });
    const move = async ({ id }: StaffResponse, direction: string) => {
      const { status } = await business.send('post', `/staff/${id}/move`, { direction });
      expect(status).toBe(204);
      return business.names();
    };
    expect(await move(a, 'up')).toBe('a,b,c');
    expect(await move(c, 'up')).toBe('a,c,b');
    await business.send('post', `/staff/${c.id}/archive`);
    expect(await move(a, 'down')).toBe('b,a');
    await business.send('post', `/staff/${c.id}/restore`);
    expect(await business.names()).toBe('b,a,c');
    const wrong = await business.send('post', `/staff/${b.id}/move`, { direction: 'left' });
    expect(wrong.status).toBe(400);
  });

  it('of another business, or that does not exist, cannot be found', async () => {
    const [business, other] = [await newBusiness(), await newBusiness()];
    const foreign = await other.add();
    for (const id of [foreign.id, randomUUID()]) {
      const answers = [
        await business.send('patch', `/staff/${id}`, maren),
        await business.send('put', `/staff/${id}/bookable`, { bookable: false }),
        await business.send('post', `/staff/${id}/move`, { direction: 'up' }),
        await business.send('post', `/staff/${id}/archive`),
        await business.send('post', `/staff/${id}/restore`),
        await business.upload(id, png()),
        await business.send('delete', `/staff/${id}/photo`),
        await business.send('post', '/services', { ...service, staffIds: [id] }),
      ];
      for (const { status, body } of answers) {
        expect(status).toBe(404);
        expect(body).toMatchObject({ code: 'STAFF_NOT_FOUND' });
      }
    }
    expect(await other.list()).toEqual([foreign]);
    // Refused as a whole.
    expect((await business.send('get', '/services')).body).toMatchObject({ services: [] });
  });
});

describe('the login', () => {
  it('belongs to one person, also when two ask at the same moment', async () => {
    const business = await newBusiness();
    const [login] = await business.members();
    const membershipId = login?.id;
    const answers = await Promise.all(
      ['a', 'b'].map((name) => business.send('post', '/staff', { ...maren, name, membershipId })),
    );
    expect(answers.map(({ status }) => status).toSorted()).toEqual([201, 409]);
    expect(answers.find(({ status }) => status === 409)?.body).toMatchObject({
      code: 'LOGIN_TAKEN',
    });
    const other = await business.add({ name: 'c' });
    const taken = await business.send('patch', `/staff/${other.id}`, { ...maren, membershipId });
    expect(taken.status).toBe(409);
  });

  it('has to be on the team', async () => {
    const [business, other] = [await newBusiness(), await newBusiness()];
    const [foreign] = await other.members();
    for (const membershipId of [foreign?.id, randomUUID()]) {
      const response = await business.send('post', '/staff', { ...maren, membershipId });
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'MEMBER_NOT_FOUND' });
    }
  });

  it('is free again after archiving, and restoring does not take it back', async () => {
    const business = await newBusiness();
    const [login] = await business.members();
    const membershipId = login?.id;
    const first = await business.add({ membershipId });
    for (const change of ['archive', 'archive']) {
      expect((await business.send('post', `/staff/${first.id}/${change}`)).status).toBe(204);
    }
    const second = await business.add({ name: 'Second', membershipId });
    await business.send('post', `/staff/${first.id}/restore`);
    const staff = await business.list();
    expect(staff.map(({ id, membershipId }) => [id, membershipId])).toEqual([
      [second.id, membershipId],
      [first.id, null],
    ]);
    expect(await business.members()).toHaveLength(1);
  });

  it('is cleared when its member is removed, and the profile stays', async () => {
    const business = await newBusiness();
    const guest = await api.signUp();
    const invitation = await business.send('post', '/invitations', {
      email: guest.email,
      role: 'staff',
    });
    const token = (invitation.body as InvitationResponse).url.split('/').at(-1);
    await api.call('post', '/invitations/accept', guest.token).send({ token });
    const member = (await business.members()).find(({ email }) => email === guest.email);
    const person = await business.add({ membershipId: member?.id });
    expect((await business.send('delete', `/members/${member?.id}`)).status).toBe(204);
    expect(await business.list()).toEqual([{ ...person, membershipId: null }]);
  });
});

describe('who offers what', () => {
  it('can be changed from both sides', async () => {
    const business = await newBusiness();
    const cut = await business.addService();
    const maren = await business.add({ serviceIds: [cut, cut] });
    const soren = await business.add({ name: 'Soren' });
    const colour = await business.addService({ staffIds: [maren.id, soren.id] });
    expect(await business.servicesOf(maren.id)).toEqual([cut, colour].toSorted());
    expect(await business.servicesOf(soren.id)).toEqual([colour]);

    await business.send('patch', `/services/${colour}`, { ...service, staffIds: [soren.id] });
    expect(await business.servicesOf(maren.id)).toEqual([cut]);
    // Without the list, nothing changes.
    await business.send('patch', `/services/${colour}`, { ...service, name: 'Balayage' });
    expect(await business.servicesOf(soren.id)).toEqual([colour]);
  });

  it('keeps what is archived, although the forms do not show it', async () => {
    const business = await newBusiness();
    const cut = await business.addService();
    const colour = await business.addService();
    const person = await business.add({ serviceIds: [cut, colour] });
    await business.send('post', `/services/${cut}/archive`);
    await business.send('patch', `/staff/${person.id}`, { ...maren, serviceIds: [] });
    expect(await business.servicesOf(person.id)).toEqual([cut]);

    await business.send('post', `/staff/${person.id}/archive`);
    await business.send('post', `/services/${cut}/restore`);
    await business.send('patch', `/services/${cut}`, { ...service, staffIds: [] });
    expect(await business.servicesOf(person.id)).toEqual([cut]);
  });

  it('refuses services of another business', async () => {
    const [business, other] = [await newBusiness(), await newBusiness()];
    const response = await business.send('post', '/staff', {
      ...maren,
      serviceIds: [await other.addService()],
    });
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'SERVICE_NOT_FOUND' });
    expect(await business.list()).toEqual([]);
  });
});

describe('deleting someone', () => {
  const soon = {
    startsAt: new Date('2099-12-28T09:00:00Z'),
    endsAt: new Date('2099-12-28T10:00Z'),
  };

  it('removes an archived person with everything about them, but not the history', async () => {
    const business = await newBusiness();
    const haircut = await business.addService();
    const { id } = await business.add({ serviceIds: [haircut] });
    const other = await business.add({ name: 'Soren' });
    const { photoUrl } = (await business.upload(id, png())).body as StaffResponse;
    await business.send('post', `/staff/${id}/archive`);
    const response = await business.send('delete', `/staff/${id}`);
    expect(response.status).toBe(204);
    expect((await fetch(`${photoUrl}?${randomUUID()}`)).status).not.toBe(200);
    expect(await business.list()).toEqual([other]);
    expect((await business.send('delete', `/staff/${id}`)).status).toBe(404);
    const actions = await business.actions();
    expect(actions.at(-1)).toEqual({ action: 'staff.deleted', data: {} });
  });

  it('refuses people who are not archived', async () => {
    const business = await newBusiness();
    const person = await business.add();
    const response = await business.send('delete', `/staff/${person.id}`);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'STAFF_NOT_ARCHIVED' });
    expect(await business.list()).toEqual([person]);
  });

  it.each(['confirmed', 'cancelled'] as const)(
    'refuses people with a %s appointment',
    async (status) => {
      const business = await newBusiness();
      const { id: staffId } = await business.add();
      const { photoUrl } = (await business.upload(staffId, png())).body as StaffResponse;
      await addTestAppointment(api.db, { tenantId: business.id, staffId, status, ...soon });
      await business.send('post', `/staff/${staffId}/archive`);
      const response = await business.send('delete', `/staff/${staffId}`);
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'STAFF_HAS_APPOINTMENTS' });
      expect(await business.list()).toMatchObject([{ id: staffId, hasAppointments: true }]);
      expect((await fetch(photoUrl ?? '')).status).toBe(200);
    },
  );

  it('leaves a person or an appointment without one, never half of it', async () => {
    const business = await newBusiness();
    const { id: staffId } = await business.add();
    await business.send('post', `/staff/${staffId}/archive`);
    const [response, booking] = await Promise.all([
      business.send('delete', `/staff/${staffId}`),
      addTestAppointment(api.db, { tenantId: business.id, staffId, ...soon }).then(
        () => 'booked',
        () => 'refused',
      ),
    ]);
    expect([response.status, booking]).toEqual(
      booking === 'booked' ? [409, 'booked'] : [204, 'refused'],
    );
    expect(await business.list()).toHaveLength(booking === 'booked' ? 1 : 0);
  });

  it('cannot find people of another business', async () => {
    const [business, other] = [await newBusiness(), await newBusiness()];
    const { id } = await other.add();
    await other.send('post', `/staff/${id}/archive`);
    expect((await business.send('delete', `/staff/${id}`)).status).toBe(404);
    expect((await business.send('delete', '/staff/nobody')).status).toBe(400);
    expect(await other.list()).toHaveLength(1);
  });
});

describe('the photo', () => {
  const exists = async (url: string | null) =>
    (await fetch(`${url}?${randomUUID()}`)).status === 200;

  it('is stored, replaced and removed together with its file', async () => {
    const business = await newBusiness();
    const { id } = await business.add();
    const first = (await business.upload(id, png())).body as StaffResponse;
    expect(first.photoUrl).toContain(`/${business.id}/staff-`);
    expect(await exists(first.photoUrl)).toBe(true);
    const second = (await business.upload(id, png(4, 4))).body as StaffResponse;
    expect(await exists(first.photoUrl)).toBe(false);
    expect(await business.list()).toEqual([second]);
    const removed = (await business.send('delete', `/staff/${id}/photo`)).body as StaffResponse;
    expect(removed.photoUrl).toBeNull();
    expect(await exists(second.photoUrl)).toBe(false);
  });

  it.each([
    ['a script with the name of an image', Buffer.from('<script>alert(1)</script>'.repeat(9)), 422],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), 422],
    ['a huge picture in a small file', png(4097, 1), 422],
    ['a file that is too large', Buffer.alloc(900 * 1024 + 1), 413],
  ])('refuses %s', async (_name, file, status) => {
    const save = vi.spyOn(FilesService.prototype, 'save');
    const business = await newBusiness();
    const { id } = await business.add();
    expect((await business.upload(id, file)).status).toBe(status);
    expect((await business.send('put', `/staff/${id}/photo`)).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it('leaves no file behind when the person does not exist', async () => {
    const save = vi.spyOn(FilesService.prototype, 'save');
    const business = await newBusiness();
    expect((await business.upload(randomUUID(), png())).status).toBe(404);
    const key = save.mock.calls[0]?.[0] ?? '';
    expect(key).toContain(business.id);
    expect(await exists(api.app.get(FilesService).urlOf(key))).toBe(false);
  });
});
