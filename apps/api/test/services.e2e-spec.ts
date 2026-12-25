import { randomUUID } from 'node:crypto';
import type {
  BusinessResponse,
  ProfileResponse,
  ServiceCategoryResponse,
  ServiceListResponse,
  ServiceResponse,
} from '@bookly/shared';
import { startApi, type HttpMethod, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());

const haircut = {
  ...{ name: 'Haircut', categoryId: null, description: null, durationMin: 45 },
  ...{ bufferBeforeMin: 0, bufferAfterMin: 0, priceMinor: 8500, currency: 'EUR' },
};

async function newBusiness(currency = 'EUR') {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Services', timezone: 'Europe/Copenhagen', currency });
  const { id } = created.body as BusinessResponse;
  const send = (method: HttpMethod, path: string, body?: object) => {
    const call = api.call(method, `/businesses/${id}${path}`, owner.token);
    return body ? call.send(body) : call;
  };
  const list = async () => (await send('get', '/services')).body as ServiceListResponse;
  return {
    id,
    send,
    list,
    add: async (input: object = {}) => {
      const response = await send('post', '/services', { ...haircut, currency, ...input });
      expect(response.status).toBe(201);
      return response.body as ServiceResponse;
    },
    addCategory: async (name: string) => {
      const response = await send('post', '/service-categories', { name });
      expect(response.status).toBe(201);
      return response.body as ServiceCategoryResponse;
    },
    /** The names of the services that are not archived, in order. */
    names: async (categoryId: string | null = null) =>
      (await list()).services
        .filter((item) => item.active && item.categoryId === categoryId)
        .map(({ name }) => name)
        .join(),
    prices: async () => (await list()).services.map(({ priceMinor }) => priceMinor),
    setCurrency: async (next: string) => {
      const profile = (await send('get', '/profile')).body as ProfileResponse;
      return send('patch', '/profile', { ...profile, currency: next });
    },
    actions: async () => {
      const entries = await api.db.withTenant(id, (tx) =>
        tx.auditLogEntry.findMany({ orderBy: { createdAt: 'asc' } }),
      );
      return entries.map(({ action, data }) => ({ action, data }));
    },
  };
}

describe('services', () => {
  it('start empty, and can be added and changed', async () => {
    const business = await newBusiness();
    expect(await business.list()).toEqual({ currency: 'EUR', categories: [], services: [] });

    const service = await business.add({ name: ' Haircut ', description: ' ' });
    const { currency: _, ...fields } = haircut;
    expect(service).toEqual({ ...fields, id: service.id, active: true });

    const changes = {
      ...{ name: 'Colour', description: 'With a wash', durationMin: 90 },
      ...{ bufferBeforeMin: 10, bufferAfterMin: 15, priceMinor: 0 },
    };
    const input = { ...haircut, ...changes };
    const changed = await business.send('patch', `/services/${service.id}`, input);
    expect(changed.status).toBe(200);
    expect(changed.body).toEqual({ ...service, ...changes });
    expect((await business.list()).services).toEqual([changed.body]);

    // Saving without a change is not worth an entry.
    await business.send('patch', `/services/${service.id}`, input);
    expect((await business.actions()).filter(({ action }) => action.startsWith('service'))).toEqual(
      [
        { action: 'service.created', data: {} },
        { action: 'service.changed', data: { fields: expect.arrayContaining(['priceMinor']) } },
      ],
    );
  });

  it.each([
    ['name', ' '],
    ['name', 'x'.repeat(101)],
    ['description', 'x'.repeat(501)],
    ['durationMin', 4],
    ['durationMin', 721],
    ['durationMin', 45.5],
    ['durationMin', '45'],
    ['bufferBeforeMin', -1],
    ['bufferAfterMin', 241],
    ['priceMinor', -1],
    ['priceMinor', 85.5],
    ['priceMinor', 1_000_000_001],
    ['currency', 'EURO'],
    ['categoryId', 'hair'],
  ])('refuse %s %j', async (field, value) => {
    const business = await newBusiness();
    const { id } = await business.add();
    const input = { ...haircut, [field]: value };
    for (const [method, path] of [
      ['post', '/services'],
      ['patch', `/services/${id}`],
    ] as const) {
      const response = await business.send(method, path, input);
      expect(response.status).toBe(400);
      expect((response.body as { issues: string[] }).issues[0]).toMatch(new RegExp(`^${field}: `));
    }
  });

  it('move past each other, but not past the ends or archived ones', async () => {
    const business = await newBusiness();
    const a = await business.add({ name: 'a' });
    const b = await business.add({ name: 'b' });
    const c = await business.add({ name: 'c' });
    const move = async ({ id }: ServiceResponse, direction: string) => {
      const { status } = await business.send('post', `/services/${id}/move`, { direction });
      expect(status).toBe(204);
      return business.names();
    };
    expect(await move(a, 'up')).toBe('a,b,c');
    expect(await move(c, 'down')).toBe('a,b,c');
    expect(await move(c, 'up')).toBe('a,c,b');
    expect(await move(a, 'down')).toBe('c,a,b');

    await business.send('post', `/services/${a.id}/archive`);
    expect(await move(b, 'up')).toBe('b,c');
    await business.send('post', `/services/${a.id}/restore`);
    expect(await business.names()).toBe('b,c,a');

    const wrong = await business.send('post', `/services/${a.id}/move`, { direction: 'left' });
    expect(wrong.status).toBe(400);
  });

  it('keep a complete order when several people move them at once', async () => {
    const business = await newBusiness();
    const services: ServiceResponse[] = [];
    for (const name of ['a', 'b', 'c', 'd']) services.push(await business.add({ name }));
    await Promise.all(
      services.flatMap(({ id }) =>
        ['up', 'down'].map((direction) =>
          business.send('post', `/services/${id}/move`, { direction }),
        ),
      ),
    );
    expect((await business.names()).split(',').sort()).toEqual(['a', 'b', 'c', 'd']);
    const rows = await api.db.withTenant(business.id, (tx) => tx.service.findMany());
    expect(new Set(rows.map(({ position }) => position)).size).toBe(4);
  });

  it('are archived and restored, safe to repeat', async () => {
    const business = await newBusiness();
    const { id } = await business.add();
    for (const [change, active] of [
      ['archive', false],
      ['archive', false],
      ['restore', true],
      ['restore', true],
    ] as const) {
      expect((await business.send('post', `/services/${id}/${change}`)).status).toBe(204);
      expect((await business.list()).services[0]?.active).toBe(active);
    }
    const actions = (await business.actions()).map(({ action }) => action);
    expect(actions.filter((action) => /archived|restored/.test(action))).toEqual([
      'service.archived',
      'service.restored',
    ]);
  });

  it('of another business, or that do not exist, cannot be found', async () => {
    const [business, other] = [await newBusiness(), await newBusiness()];
    const foreign = await other.add();
    for (const id of [foreign.id, randomUUID()]) {
      const answers = [
        await business.send('patch', `/services/${id}`, haircut),
        await business.send('post', `/services/${id}/move`, { direction: 'up' }),
        await business.send('post', `/services/${id}/archive`),
        await business.send('post', `/services/${id}/restore`),
      ];
      for (const { status, body } of answers) {
        expect(status).toBe(404);
        expect(body).toMatchObject({ code: 'SERVICE_NOT_FOUND' });
      }
    }
    expect((await other.list()).services).toEqual([foreign]);
    expect((await business.send('post', '/services/x/archive')).status).toBe(400);
  });
});

describe('categories', () => {
  it('can be added, renamed and moved', async () => {
    const business = await newBusiness();
    const hair = await business.addCategory('Hair');
    const nails = await business.addCategory('Nails');
    const order = async () => (await business.list()).categories.map(({ name }) => name).join();
    const path = `/service-categories/${nails.id}`;

    await business.send('post', `${path}/move`, { direction: 'down' });
    expect(await order()).toBe('Hair,Nails');
    await business.send('post', `${path}/move`, { direction: 'up' });
    expect(await order()).toBe('Nails,Hair');

    const renamed = await business.send('patch', `/service-categories/${hair.id}`, {
      name: ' Cuts ',
    });
    expect(renamed.body).toEqual({ id: hair.id, name: 'Cuts' });
    expect(await order()).toBe('Nails,Cuts');

    for (const name of [' ', 'x'.repeat(101)]) {
      expect((await business.send('post', '/service-categories', { name })).status).toBe(400);
      expect((await business.send('patch', path, { name })).status).toBe(400);
    }
    expect((await business.send('post', `${path}/move`, {})).status).toBe(400);
  });

  it('get a service at the end, and order their services on their own', async () => {
    const business = await newBusiness();
    const hair = await business.addCategory('Hair');
    const a = await business.add({ name: 'a' });
    await business.add({ name: 'b', categoryId: hair.id });
    await business.add({ name: 'c' });
    await business.add({ name: 'd', categoryId: hair.id });

    // Its neighbour is c, not b.
    await business.send('post', `/services/${a.id}/move`, { direction: 'down' });
    expect(await business.names()).toBe('c,a');
    await business.send('patch', `/services/${a.id}`, {
      ...haircut,
      name: 'a',
      categoryId: hair.id,
    });
    expect(await business.names(hair.id)).toBe('b,d,a');
  });

  it('leave their services behind, in the same order, when deleted', async () => {
    const business = await newBusiness();
    const hair = await business.addCategory('Hair');
    await business.add({ name: 'a', categoryId: hair.id });
    await business.add({ name: 'b', categoryId: hair.id });
    const old = await business.add({ name: 'old', categoryId: hair.id });
    await business.send('post', `/services/${old.id}/archive`);
    await business.add({ name: 'c' });

    expect((await business.send('delete', `/service-categories/${hair.id}`)).status).toBe(204);
    expect((await business.list()).categories).toEqual([]);
    expect(await business.names()).toBe('c,a,b');
    expect((await business.list()).services).toHaveLength(4);
  });

  it('of another business, or that do not exist, cannot be found', async () => {
    const [business, other] = [await newBusiness(), await newBusiness()];
    const foreign = await other.addCategory('Hair');
    const { id: serviceId } = await business.add();
    for (const id of [foreign.id, randomUUID()]) {
      const answers = [
        await business.send('patch', `/service-categories/${id}`, { name: 'x' }),
        await business.send('post', `/service-categories/${id}/move`, { direction: 'up' }),
        await business.send('delete', `/service-categories/${id}`),
        await business.send('post', '/services', { ...haircut, categoryId: id }),
        await business.send('patch', `/services/${serviceId}`, { ...haircut, categoryId: id }),
      ];
      for (const { status, body } of answers) {
        expect(status).toBe(404);
        expect(body).toMatchObject({ code: 'CATEGORY_NOT_FOUND' });
      }
    }
    expect((await other.list()).categories).toEqual([foreign]);
  });
});

describe('a new currency', () => {
  it('keeps the numbers, also with other decimals and for archived services', async () => {
    const business = await newBusiness();
    const other = await newBusiness();
    await other.add();
    await business.add({ priceMinor: 8500 });
    await business.add({ priceMinor: 8550 });
    await business.add({ priceMinor: 0 });
    const old = await business.add({ priceMinor: 1000 });
    await business.send('post', `/services/${old.id}/archive`);

    for (const [currency, prices] of [
      ['USD', [8500, 8550, 0, 1000]],
      ['JPY', [85, 86, 0, 10]],
      ['KWD', [85000, 86000, 0, 10000]],
      ['HUF', [8500, 8600, 0, 1000]],
    ] as const) {
      expect((await business.setCurrency(currency)).status).toBe(200);
      expect(await business.prices()).toEqual(prices);
      expect((await business.list()).currency).toBe(currency);
    }
    expect(await other.prices()).toEqual([8500]);

    const entries = (await business.actions()).filter(
      ({ action }) => action === 'business.currency_changed',
    );
    expect(entries[0]?.data).toEqual({ from: 'EUR', to: 'USD', prices: 3 });
    expect(entries).toHaveLength(4);
  });

  it('is refused as a whole when a price would be too high', async () => {
    const business = await newBusiness('JPY');
    await business.add({ priceMinor: 100 });
    await business.add({ priceMinor: 10_000_001 });
    const refused = await business.setCurrency('EUR');
    expect(refused.status).toBe(422);
    expect(refused.body).toMatchObject({ code: 'PRICE_TOO_HIGH' });
    expect(await business.prices()).toEqual([100, 10_000_001]);
    expect((await business.list()).currency).toBe('JPY');
  });

  it('refuses a price that was entered in the old one', async () => {
    const business = await newBusiness();
    const { id } = await business.add();
    await business.setCurrency('JPY');
    for (const response of [
      await business.send('post', '/services', haircut),
      await business.send('patch', `/services/${id}`, haircut),
    ]) {
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'CURRENCY_CHANGED' });
    }
    expect(await business.prices()).toEqual([85]);
  });

  it('never mixes with a service that is saved at the same moment', async () => {
    const business = await newBusiness();
    const [added] = await Promise.all([
      business.send('post', '/services', haircut),
      business.setCurrency('JPY'),
    ]);
    // Either it was first and got converted, or it was refused.
    expect(await business.prices()).toEqual(added.status === 201 ? [85] : []);
    expect([201, 409]).toContain(added.status);
  });
});
