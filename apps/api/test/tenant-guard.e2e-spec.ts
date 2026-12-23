import { randomUUID } from 'node:crypto';
import { createBusiness } from '@bookly/domain';
import { Controller, Get } from '@nestjs/common';
import { startApi, type TestApi, type TestUser } from './api.js';

/** Has no check of its own, so only TenantGuard can refuse a request. */
@Controller('probe/:tenantId')
class ProbeController {
  @Get()
  get() {
    return { reached: true };
  }
}

let api: TestApi;
let owner: TestUser;
let tenantId: string;

beforeAll(async () => {
  api = await startApi({ controllers: [ProbeController] });
  owner = await api.signUp();
  const input = { name: 'Probe', timezone: 'UTC', currency: 'EUR' };
  tenantId = (await createBusiness(api.db, owner.id, input)).id;
});
afterAll(() => api.stop());

it('lets a member through', async () => {
  const response = await api.call('get', `/probe/${tenantId}`, owner.token);
  expect(response.body).toEqual({ reached: true });
});

it('answers "not found" to everyone else', async () => {
  const outsider = await api.signUp();
  for (const id of [tenantId, randomUUID(), 'not-a-uuid']) {
    const response = await api.call('get', `/probe/${id}`, outsider.token);
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'BUSINESS_NOT_FOUND' });
  }
});

it('needs a login first', async () => {
  expect((await api.call('get', `/probe/${tenantId}`)).status).toBe(401);
});
