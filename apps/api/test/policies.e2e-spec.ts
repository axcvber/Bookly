import type { BusinessResponse, Policies } from '@bookly/shared';
import { startApi, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
});
afterAll(() => api.stop());

const defaults: Policies = {
  ...{ slotIntervalMin: 15, minNoticeMin: 120, maxDaysAhead: 60 },
  ...{ freeCancellationMin: 1440, customersCanReschedule: true, keepsLatePayment: true },
};

async function newBusiness() {
  const created = await api
    .call('post', '/businesses', owner.token)
    .send({ name: 'Policies', timezone: 'Europe/Copenhagen', currency: 'EUR' });
  const { id } = created.body as BusinessResponse;
  const path = `/businesses/${id}/policies`;
  return {
    get: async () => {
      const response = await api.call('get', path, owner.token);
      expect(response.status).toBe(200);
      return response.body as Policies;
    },
    set: (input: object) => api.call('put', path, owner.token).send(input),
    audit: () =>
      api.db.withTenant(id, (tx) =>
        tx.auditLogEntry.findMany({ where: { action: 'business.policies_changed' } }),
      ),
  };
}

it('start with the defaults and can be changed, also to the limits', async () => {
  const [business, other] = [await newBusiness(), await newBusiness()];
  expect(await business.get()).toEqual(defaults);
  for (const input of [
    {
      ...{ slotIntervalMin: 60, minNoticeMin: 0, maxDaysAhead: 7 },
      ...{ freeCancellationMin: 0, customersCanReschedule: false, keepsLatePayment: false },
    },
    {
      ...{ slotIntervalMin: 5, minNoticeMin: 10_080, maxDaysAhead: 365 },
      ...{ freeCancellationMin: 10_080, customersCanReschedule: true, keepsLatePayment: true },
    },
  ]) {
    const changed = await business.set(input);
    expect(changed.status).toBe(200);
    expect(changed.body).toEqual(input);
    expect(await business.get()).toEqual(input);
  }
  expect(await other.get()).toEqual(defaults);
});

it.each([
  ['slotIntervalMin', 0],
  ['slotIntervalMin', 45],
  ['minNoticeMin', -1],
  ['minNoticeMin', 10_081],
  ['minNoticeMin', 1.5],
  ['maxDaysAhead', 6],
  ['maxDaysAhead', 366],
  ['freeCancellationMin', -1],
  ['freeCancellationMin', 10_081],
  ['freeCancellationMin', '60'],
  ['customersCanReschedule', 'yes'],
  ['customersCanReschedule', undefined],
  ['keepsLatePayment', undefined],
])('refuse %s %j and stay as they were', async (field, value) => {
  const business = await newBusiness();
  const response = await business.set({ ...defaults, [field]: value });
  expect(response.status).toBe(400);
  expect((response.body as { issues: string[] }).issues[0]).toMatch(new RegExp(`^${field}`));
  expect(await business.get()).toEqual(defaults);
});

it('are only written down when something changed', async () => {
  const business = await newBusiness();
  await business.set(defaults);
  expect(await business.audit()).toEqual([]);
  await business.set({ ...defaults, maxDaysAhead: 90, customersCanReschedule: false });
  expect(await business.audit()).toMatchObject([
    { actor: `user:${owner.id}`, data: { fields: ['maxDaysAhead', 'customersCanReschedule'] } },
  ]);
});
