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
    expect(await business.list()).toEqual({
      ...{ currency: 'EUR', canTakePayments: false, categories: [], services: [] },
    });

    const service = await business.add({ name: ' Haircut ', description: ' ' });
    const { currency: _, ...fields } = haircut;
    const unpaid = { paymentMode: 'none', depositMinor: null };
    expect(service).toEqual({ ...fields, ...unpaid, id: service.id, active: true });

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
    ['payment', { mode: 'later' }],
    ['payment', { mode: 'deposit' }],
    ['payment', { mode: 'deposit', depositMinor: 0 }],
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
      expect((response.body as { issues: string[] }).issues[0]).toMatch(
        new RegExp(`^${field}[:.]`),
      );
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

describe('online payments', () => {
  /** What Stripe said about the account of the business. */
  const setStripe = (id: string, status: 'ready' | 'in_review' | null) =>
    api.db.withTenant(id, (tx) =>
      tx.tenant.update({
        where: { id },
        data: {
          stripeAccountStatus: status,
          stripeAccountId: status && `acct_${id.replaceAll('-', '')}`,
          stripeCheckedAt: status && new Date(),
        },
      }),
    );
  const deposit = (depositMinor: number) => ({ payment: { mode: 'deposit', depositMinor } });
  const full = { payment: { mode: 'full' } };
  const codeOf = ({ status, body }: { status: number; body: unknown }) =>
    `${status} ${(body as { code?: string }).code}`;

  it('need a Stripe account that is ready, also for a service that exists', async () => {
    const business = await newBusiness();
    const { id } = await business.add();
    for (const status of [null, 'in_review'] as const) {
      await setStripe(business.id, status);
      expect((await business.list()).canTakePayments).toBe(false);
      for (const payment of [deposit(2000), full]) {
        const input = { ...haircut, ...payment };
        expect(codeOf(await business.send('post', '/services', input))).toBe(
          '409 PAYMENTS_NOT_READY',
        );
        expect(codeOf(await business.send('patch', `/services/${id}`, input))).toBe(
          '409 PAYMENTS_NOT_READY',
        );
      }
    }
    expect((await business.list()).services).toHaveLength(1);

    await setStripe(business.id, 'ready');
    expect((await business.list()).canTakePayments).toBe(true);
    expect(await business.add(deposit(2000))).toMatchObject({
      ...{ paymentMode: 'deposit', depositMinor: 2000 },
    });
    const changed = await business.send('patch', `/services/${id}`, { ...haircut, ...full });
    expect(changed.body).toMatchObject({ paymentMode: 'full', depositMinor: null });
  });

  it('stay when a form does not mention them, also without Stripe', async () => {
    const business = await newBusiness();
    await setStripe(business.id, 'ready');
    const { id } = await business.add(deposit(2000));
    await setStripe(business.id, null);
    const path = `/services/${id}`;
    const kept = { paymentMode: 'deposit', depositMinor: 2000 };

    const renamed = await business.send('patch', path, { ...haircut, name: 'Trim' });
    expect(renamed.body).toMatchObject({ name: 'Trim', ...kept });
    // The form of the dashboard sends what was there.
    const same = await business.send('patch', path, { ...haircut, ...deposit(1500) });
    expect(same.body).toMatchObject({ ...kept, depositMinor: 1500 });
    // Another kind of payment is a new one.
    expect(codeOf(await business.send('patch', path, { ...haircut, ...full }))).toBe(
      '409 PAYMENTS_NOT_READY',
    );
    const none = await business.send('patch', path, { ...haircut, payment: { mode: 'none' } });
    expect(none.body).toMatchObject({ paymentMode: 'none', depositMinor: null });
  });

  it('refuse amounts that nobody could pay', async () => {
    const business = await newBusiness();
    await setStripe(business.id, 'ready');
    for (const change of [
      deposit(49),
      deposit(8500),
      deposit(9000),
      { ...full, priceMinor: 0 },
      { ...full, priceMinor: 49 },
    ]) {
      const response = await business.send('post', '/services', { ...haircut, ...change });
      expect(codeOf(response)).toBe('422 PAYMENT_NOT_VALID');
    }
    // Also when only the price changes.
    const { id } = await business.add(deposit(2000));
    const cheaper = { ...haircut, priceMinor: 2000 };
    expect(codeOf(await business.send('patch', `/services/${id}`, cheaper))).toBe(
      '422 PAYMENT_NOT_VALID',
    );

    const iceland = await newBusiness('ISK');
    await setStripe(iceland.id, 'ready');
    const króna = { ...haircut, currency: 'ISK', ...full };
    expect(codeOf(await iceland.send('post', '/services', króna))).toBe('422 PAYMENT_NOT_VALID');
  });

  it('follow a new currency, or end where they no longer work', async () => {
    const business = await newBusiness();
    await setStripe(business.id, 'ready');
    const kept = await business.add({ name: 'kept', ...deposit(2000) });
    const small = await business.add({ name: 'small', ...deposit(100) });
    const rounded = await business.add({ name: 'rounded', priceMinor: 6040, ...deposit(6010) });
    const whole = await business.add({ name: 'whole', ...full });
    const payments = async () =>
      Object.fromEntries(
        (await business.list()).services.map((item) => [
          item.id,
          item.depositMinor ?? item.paymentMode,
        ]),
      );

    // In Denmark, the least is 2.50.
    expect((await business.setCurrency('DKK')).status).toBe(200);
    const after = { [kept.id]: 2000, [small.id]: 'none', [whole.id]: 'full' };
    expect(await payments()).toEqual({ ...after, [rounded.id]: 6010 });
    // 60.40 and 60.10 both become 60, and the least is 50.
    expect((await business.setCurrency('JPY')).status).toBe(200);
    expect(await payments()).toEqual({
      ...{ [kept.id]: 'none', [small.id]: 'none', [whole.id]: 'full', [rounded.id]: 'none' },
    });
    expect((await business.setCurrency('ISK')).status).toBe(200);
    expect(new Set(Object.values(await payments()))).toEqual(new Set(['none']));

    const entries = (await business.actions()).filter(
      ({ action }) => action === 'business.currency_changed',
    );
    expect(entries.map(({ data }) => (data as object)['paymentsRemoved' as never])).toEqual([
      1, 2, 1,
    ]);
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
    expect(entries[0]?.data).toEqual({
      ...{ from: 'EUR', to: 'USD', prices: 3, paymentsRemoved: 0 },
    });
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
