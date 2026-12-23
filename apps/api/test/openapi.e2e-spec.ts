import { createOpenApiDocument } from '../src/openapi/openapi.js';
import { startApi, type TestApi } from './api.js';

/** Open to everyone. Add a route here only on purpose. */
const publicRoutes = ['GET /health'];

interface Operation {
  summary?: string;
  security?: unknown[];
  requestBody?: { content: Record<string, { schema: { properties?: object } }> };
  responses: Record<string, { content?: Record<string, { schema?: object }> }>;
}

let api: TestApi;
let routes: { name: string; method: 'get' | 'post'; path: string; operation: Operation }[];

beforeAll(async () => {
  api = await startApi();
  const paths = createOpenApiDocument(api.app).paths as Record<string, Record<string, Operation>>;
  routes = Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      name: `${method.toUpperCase()} ${path}`,
      method: method as 'get' | 'post',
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
      'GET /health',
      'GET /me',
      'POST /businesses',
      'POST /businesses/{tenantId}/invitations',
      'POST /invitations/accept',
    ]);
  });

  it('has a summary, a response schema and documented errors', () => {
    const incomplete = routes.filter(({ operation }) => {
      const statuses = Object.keys(operation.responses);
      const success = statuses.filter((status) => status.startsWith('2'));
      return !(
        operation.summary &&
        success.length === 1 &&
        statuses.every((status) => schemaOf(operation, status)) &&
        operation.responses['500']
      );
    });
    expect(incomplete.map(({ name }) => name)).toEqual([]);
  });

  it('documents its body and the answer to invalid input', () => {
    const incomplete = routes.filter(({ method, operation }) => {
      const body = operation.requestBody?.content['application/json']?.schema.properties;
      return method === 'post' && !(body && operation.responses['400']);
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
