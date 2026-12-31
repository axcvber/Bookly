import { createOpenApiDocument } from '../src/openapi/openapi.js';
import { startApi, type HttpMethod, type TestApi } from './api.js';

/** Open to everyone. Add a route here only on purpose. */
const publicRoutes = [
  'POST /public/auth-attempts',
  'GET /health',
  'GET /public/businesses/{slug}',
  'GET /public/businesses/{slug}/availability',
  'POST /public/businesses/{slug}/appointments',
  'GET /public/businesses/{slug}/payments/{paymentId}',
  'POST /public/businesses/{slug}/payments/{paymentId}/release',
  'GET /public/appointments/{token}',
  'GET /public/appointments/{token}/availability',
  'POST /public/appointments/{token}/cancel',
  'POST /public/appointments/{token}/move',
  'POST /webhooks/stripe/connect',
  'POST /webhooks/stripe/billing',
];

/** Changes something without needing a body. */
const withoutBody = [
  'POST /public/businesses/{slug}/payments/{paymentId}/release',
  'POST /businesses/{tenantId}/appointments/{appointmentId}/cancel',
  'POST /businesses/{tenantId}/appointments/{appointmentId}/no-show',
  'POST /businesses/{tenantId}/appointments/{appointmentId}/undo-no-show',
  'POST /businesses/{tenantId}/calendar/live-pass',
  'POST /businesses/{tenantId}/customers/{customerId}/erase',
  'POST /businesses/{tenantId}/leave',
  'POST /businesses/{tenantId}/notifications/{notificationId}/dismiss',
  'POST /businesses/{tenantId}/notifications/{notificationId}/retry',
  'POST /businesses/{tenantId}/payments/check',
  'POST /businesses/{tenantId}/payments/onboarding',
  'POST /businesses/{tenantId}/services/{serviceId}/archive',
  'POST /businesses/{tenantId}/services/{serviceId}/restore',
  'POST /businesses/{tenantId}/staff/{staffId}/archive',
  'POST /businesses/{tenantId}/staff/{staffId}/restore',
  'POST /businesses/{tenantId}/time-off/{timeOffId}/approve',
  'POST /businesses/{tenantId}/time-off/{timeOffId}/decline',
  'POST /public/appointments/{token}/cancel',
  // They have one, but it is only read after its signature was checked.
  'POST /webhooks/stripe/billing',
  'POST /webhooks/stripe/connect',
];

interface Operation {
  summary?: string;
  security?: unknown[];
  requestBody?: { content: Record<string, { schema: { properties?: object } }> };
  responses: Record<string, { content?: Record<string, { schema?: object }> }>;
}

let api: TestApi;
let routes: { name: string; method: HttpMethod; path: string; operation: Operation }[];

beforeAll(async () => {
  api = await startApi();
  const paths = createOpenApiDocument(api.app).paths as Record<string, Record<string, Operation>>;
  routes = Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      name: `${method.toUpperCase()} ${path}`,
      method: method as HttpMethod,
      path,
      operation,
    })),
  );
});
afterAll(() => api.stop());

const schemaOf = (operation: Operation, status: string) =>
  operation.responses[status]?.content?.['application/json']?.schema;

// These look at every route, so a new one that forgets something fails here.
describe('every route', () => {
  it('is in the document', () => {
    expect(routes.map(({ name }) => name).sort()).toEqual([
      'DELETE /businesses/{tenantId}/holidays/{holidayId}',
      'DELETE /businesses/{tenantId}/images/{kind}',
      'DELETE /businesses/{tenantId}/invitations/{invitationId}',
      'DELETE /businesses/{tenantId}/members/{memberId}',
      'DELETE /businesses/{tenantId}/payments',
      'DELETE /businesses/{tenantId}/service-categories/{categoryId}',
      'DELETE /businesses/{tenantId}/staff/{staffId}',
      'DELETE /businesses/{tenantId}/staff/{staffId}/overrides/{date}',
      'DELETE /businesses/{tenantId}/staff/{staffId}/photo',
      'DELETE /businesses/{tenantId}/staff/{staffId}/time-off/{timeOffId}',
      'GET /businesses/{tenantId}/appointments/choices',
      'GET /businesses/{tenantId}/appointments/times',
      'GET /businesses/{tenantId}/booking-page',
      'GET /businesses/{tenantId}/booking-page/availability',
      'GET /businesses/{tenantId}/calendar',
      'GET /businesses/{tenantId}/customers/{customerId}',
      'GET /businesses/{tenantId}/customers/{customerId}/export',
      'GET /businesses/{tenantId}/holidays',
      'GET /businesses/{tenantId}/invitations',
      'GET /businesses/{tenantId}/members',
      'GET /businesses/{tenantId}/notifications/failed',
      'GET /businesses/{tenantId}/payments',
      'GET /businesses/{tenantId}/policies',
      'GET /businesses/{tenantId}/profile',
      'GET /businesses/{tenantId}/reminders',
      'GET /businesses/{tenantId}/services',
      'GET /businesses/{tenantId}/setup',
      'GET /businesses/{tenantId}/staff',
      'GET /businesses/{tenantId}/staff/me',
      'GET /businesses/{tenantId}/staff/{staffId}/schedule',
      'GET /businesses/{tenantId}/time-off/requests',
      'GET /health',
      'GET /me',
      'GET /public/appointments/{token}',
      'GET /public/appointments/{token}/availability',
      'GET /public/businesses/{slug}',
      'GET /public/businesses/{slug}/availability',
      'GET /public/businesses/{slug}/payments/{paymentId}',
      'PATCH /businesses/{tenantId}/customers/{customerId}',
      'PATCH /businesses/{tenantId}/holidays/{holidayId}',
      'PATCH /businesses/{tenantId}/members/{memberId}',
      'PATCH /businesses/{tenantId}/profile',
      'PATCH /businesses/{tenantId}/service-categories/{categoryId}',
      'PATCH /businesses/{tenantId}/services/{serviceId}',
      'PATCH /businesses/{tenantId}/staff/{staffId}',
      'PATCH /businesses/{tenantId}/staff/{staffId}/time-off/{timeOffId}',
      'POST /businesses',
      'POST /businesses/{tenantId}/appointments',
      'POST /businesses/{tenantId}/appointments/{appointmentId}/cancel',
      'POST /businesses/{tenantId}/appointments/{appointmentId}/move',
      'POST /businesses/{tenantId}/appointments/{appointmentId}/no-show',
      'POST /businesses/{tenantId}/appointments/{appointmentId}/undo-no-show',
      'POST /businesses/{tenantId}/calendar/live-pass',
      'POST /businesses/{tenantId}/customers/list',
      'POST /businesses/{tenantId}/customers/search',
      'POST /businesses/{tenantId}/customers/{customerId}/erase',
      'POST /businesses/{tenantId}/holidays',
      'POST /businesses/{tenantId}/invitations',
      'POST /businesses/{tenantId}/leave',
      'POST /businesses/{tenantId}/notifications/{notificationId}/dismiss',
      'POST /businesses/{tenantId}/notifications/{notificationId}/retry',
      'POST /businesses/{tenantId}/payments/check',
      'POST /businesses/{tenantId}/payments/onboarding',
      'POST /businesses/{tenantId}/service-categories',
      'POST /businesses/{tenantId}/service-categories/{categoryId}/move',
      'POST /businesses/{tenantId}/services',
      'POST /businesses/{tenantId}/services/{serviceId}/archive',
      'POST /businesses/{tenantId}/services/{serviceId}/move',
      'POST /businesses/{tenantId}/services/{serviceId}/restore',
      'POST /businesses/{tenantId}/staff',
      'POST /businesses/{tenantId}/staff/{staffId}/archive',
      'POST /businesses/{tenantId}/staff/{staffId}/move',
      'POST /businesses/{tenantId}/staff/{staffId}/restore',
      'POST /businesses/{tenantId}/staff/{staffId}/time-off',
      'POST /businesses/{tenantId}/time-off/{timeOffId}/approve',
      'POST /businesses/{tenantId}/time-off/{timeOffId}/decline',
      'POST /invitations/accept',
      'POST /public/appointments/{token}/cancel',
      'POST /public/appointments/{token}/move',
      'POST /public/auth-attempts',
      'POST /public/businesses/{slug}/appointments',
      'POST /public/businesses/{slug}/payments/{paymentId}/release',
      'POST /webhooks/stripe/billing',
      'POST /webhooks/stripe/connect',
      'PUT /businesses/{tenantId}/customers/{customerId}/notes',
      'PUT /businesses/{tenantId}/images/{kind}',
      'PUT /businesses/{tenantId}/policies',
      'PUT /businesses/{tenantId}/published',
      'PUT /businesses/{tenantId}/reminders',
      'PUT /businesses/{tenantId}/staff/{staffId}/bookable',
      'PUT /businesses/{tenantId}/staff/{staffId}/hours',
      'PUT /businesses/{tenantId}/staff/{staffId}/overrides/{date}',
      'PUT /businesses/{tenantId}/staff/{staffId}/photo',
    ]);
  });

  it('has a summary, a response schema and documented errors', () => {
    const incomplete = routes.filter(({ operation }) => {
      const statuses = Object.keys(operation.responses);
      const success = statuses.filter((status) => status.startsWith('2'));
      return !(
        operation.summary &&
        success.length === 1 &&
        statuses.every((status) => status === '204' || schemaOf(operation, status)) &&
        operation.responses['500']
      );
    });
    expect(incomplete.map(({ name }) => name)).toEqual([]);
  });

  it('documents its body and the answer to invalid input', () => {
    const incomplete = routes.filter(({ name, method, path, operation }) => {
      const content = operation.requestBody?.content;
      // Files are not JSON.
      const isFile = method === 'put' && /\/(images\/\{kind\}|photo)$/.test(path);
      const type = isFile ? 'multipart/form-data' : 'application/json';
      const body = content?.[type]?.schema.properties;
      const needsBody = ['post', 'put', 'patch'].includes(method) && !withoutBody.includes(name);
      return needsBody && !(body && operation.responses['400']);
    });
    expect(incomplete.map(({ name }) => name)).toEqual([]);
  });

  it('calls the business in its address tenantId, which is what TenantGuard checks', () => {
    const inBusiness = routes.filter(({ path }) => path.startsWith('/businesses/'));
    expect(inBusiness.length).toBeGreaterThan(0);
    for (const { path } of inBusiness) expect(path).toMatch(/^\/businesses\/\{tenantId\}/);
  });

  it('needs a login, in the document and in reality, unless it is listed as public', async () => {
    const open: string[] = [];
    const undocumented: string[] = [];
    for (const { name, method, path, operation } of routes) {
      const { status } = await api.call(method, path.replace(/\{\w+\}/g, 'x'));
      if (status !== 401) open.push(name);
      const isDocumented = Boolean(operation.security?.length && operation.responses['401']);
      if (isDocumented !== (status === 401)) undocumented.push(name);
    }
    expect(open).toEqual(publicRoutes);
    expect(undocumented).toEqual([]);
  });
});

describe('the docs page', () => {
  it('is off by default', async () => {
    expect((await api.call('get', '/docs')).status).toBe(404);
    expect((await api.call('get', '/docs-json')).status).toBe(404);
  });

  it('is served when switched on', async () => {
    const withDocs = await startApi({ docs: true });
    try {
      const page = await withDocs.call('get', '/docs');
      expect(page.status).toBe(200);
      expect(page.text).toContain('swagger-ui');
      const document = await withDocs.call('get', '/docs-json');
      expect(document.body).toMatchObject({ info: { title: 'Bookly API' } });
    } finally {
      await withDocs.stop();
    }
  });
});

it('answers unknown addresses in the same shape as other errors', async () => {
  const response = await api.call('get', '/nothing-here');
  expect(response.status).toBe(404);
  expect(response.body).toEqual({ code: 'NOT_FOUND', message: 'This does not exist.' });
});

it('reports health without a login', async () => {
  const response = await api.call('get', '/health');
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: 'ok' });
});
