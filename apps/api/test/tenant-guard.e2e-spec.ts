import { randomUUID } from 'node:crypto';
import { createBusiness } from '@bookly/domain';
import { Controller, Get, Logger } from '@nestjs/common';
import { z } from 'zod';
import { Endpoint } from '../src/openapi/endpoint.decorator.js';
import { startApi, type TestApi, type TestUser } from './api.js';

/** Has no check of its own, so only TenantGuard can refuse a request. */
@Controller('probe/:tenantId')
class ProbeController {
  @Get()
  @Endpoint({ summary: 'Probe', roles: ['owner'], response: z.object({ reached: z.boolean() }) })
  get() {
    return { reached: true };
  }

  /** Somebody forgot to say who may use it. */
  @Get('forgotten')
  forgotten() {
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
  tenantId = (await createBusiness(api.db, owner, input)).id;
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

it('refuses everyone on a route that does not say who may use it', async () => {
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  const response = await api.call('get', `/probe/${tenantId}/forgotten`, owner.token);
  expect(response.status).toBe(500);
  expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR' });
});

it('needs a login first', async () => {
  expect((await api.call('get', `/probe/${tenantId}`)).status).toBe(401);
});
