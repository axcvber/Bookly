import { randomUUID } from 'node:crypto';
import { DATABASE } from '../src/database/database.constants.js';
import type { Database } from '@bookly/db';
import type { BusinessResponse, InvitationResponse } from '@bookly/shared';
import { Controller, Get, Inject, Logger } from '@nestjs/common';
import { AppLogger } from '../src/logging/app-logger.js';
import { Public } from '../src/auth/public.decorator.js';
import { startApi, type TestApi, type TestUser } from './api.js';

const secret = 'maren@example.com';

@Controller('broken')
class BrokenController {
  private readonly logger = new Logger(BrokenController.name);
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Public()
  @Get('database')
  database() {
    // PostgreSQL quotes the value in its message.
    return this.db.withTenant(
      randomUUID(),
      (tx) => tx.$queryRaw`select cast(${secret}::text as integer)`,
    );
  }

  @Public()
  @Get('careless')
  careless() {
    this.logger.log('Done', { email: secret, nested: { token: secret }, id: 'kept' });
    return {};
  }
}

let api: TestApi;
let owner: TestUser;
let business: BusinessResponse;
let written = '';

beforeAll(async () => {
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, 'write').mockImplementation((chunk) => {
      written += String(chunk);
      return true;
    });
  }
  api = await startApi({
    logger: new AppLogger({ json: true }),
    controllers: [BrokenController],
  });
  owner = await api.signUp();
  const input = { name: 'Secret Salon', timezone: 'UTC', currency: 'EUR' };
  const response = await api.call('post', '/businesses', owner.token).send(input);
  business = response.body as BusinessResponse;
});
afterAll(async () => {
  await api.stop();
  vi.restoreAllMocks();
});

type Line = Record<string, unknown>;

/** The lines about one request. Written slightly after the answer arrives. */
async function linesOf(requestId: unknown): Promise<Line[]> {
  const lines = () =>
    written
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line) as Line)
      .filter((line) => line['requestId'] === requestId);
  await vi.waitFor(() => expect(lines().some(({ context }) => context === 'Request')).toBe(true));
  return lines();
}
const idOf = (response: { headers: Line }) => response.headers['x-request-id'];

it('writes one line per request, with IDs instead of data', async () => {
  const response = await api.call('get', `/businesses/${business.id}/members`, owner.token);
  expect(await linesOf(idOf(response))).toEqual([
    {
      level: 'log',
      pid: process.pid,
      timestamp: expect.any(Number) as number,
      context: 'Request',
      message: 'GET /businesses/:tenantId/members 200',
      method: 'GET',
      route: '/businesses/:tenantId/members',
      status: 200,
      durationMs: expect.any(Number) as number,
      userId: owner.id,
      tenantId: business.id,
      requestId: idOf(response),
    },
  ]);
});

it('uses the ID from the web app, but nothing that is not an ID', async () => {
  const id = randomUUID();
  const good = await api.call('get', '/me', owner.token).set('x-request-id', id);
  expect(idOf(good)).toBe(id);
  const bad = await api.call('get', '/me', owner.token).set('x-request-id', secret);
  expect(idOf(bad)).toMatch(/^[0-9a-f-]{36}$/);
});

it('logs refused, broken and unknown requests without what was sent', async () => {
  const responses = [
    await api.call('get', '/me', `wrong-${secret}`),
    await api.call('get', `/${secret}?token=${secret}`),
    await api.call('get', `/businesses/${secret}/members`, owner.token),
    await api.call('post', '/invitations/accept', owner.token).send({ token: secret }),
    await api
      .call('post', '/businesses', owner.token)
      .set('content-type', 'application/json')
      .send(`{"name": "${secret}`),
  ];
  expect(responses.map(({ status }) => status)).toEqual([401, 404, 404, 404, 400]);
  for (const response of responses) {
    const [line] = await linesOf(idOf(response));
    expect(line).toMatchObject({ status: response.status });
  }
});

it('logs an error with its stack and request, but not its text', async () => {
  const response = await api.call('get', '/broken/database');
  expect(response.status).toBe(500);
  const lines = await linesOf(idOf(response));
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatchObject({ level: 'error', context: 'ErrorsFilter' });
  expect(lines[0]?.['stack']).toContain('at ');
  expect(lines[1]).toMatchObject({ level: 'error', status: 500 });
});

it('masks known fields when someone logs them by mistake', async () => {
  const lines = await linesOf(idOf(await api.call('get', '/broken/careless')));
  expect(lines[0]).toMatchObject({
    email: '[REDACTED]',
    nested: { token: '[REDACTED]' },
    id: 'kept',
  });
});

it('leaves the health check out', async () => {
  const id = idOf(await api.call('get', '/health'));
  await linesOf(idOf(await api.call('get', '/me', owner.token)));
  expect(written).not.toContain(id);
});

it('never wrote an email, a name, a login or an invitation link', async () => {
  const invited = await api
    .call('post', `/businesses/${business.id}/invitations`, owner.token)
    .send({ email: 'soren@example.com', role: 'staff' });
  await linesOf(idOf(invited));
  const token = (invited.body as InvitationResponse).url.split('/').at(-1);
  for (const text of [secret, 'soren', owner.email, owner.token, business.name, token]) {
    expect(text).toBeTruthy();
    expect(written.includes(String(text)), String(text).slice(0, 12)).toBe(false);
  }
});

it('never writes the token of a booking link', async () => {
  const token = 'secret-token-of-a-booking';
  for (const [method, path] of [
    ['get', ''],
    ['get', '/availability?staffId=x'],
    ['post', '/cancel'],
    ['post', '/move'],
  ] as const) {
    const response = await api.call(method, `/public/appointments/${token}${path}`);
    const [line] = await linesOf(idOf(response));
    expect(line?.['route']).toMatch(/^\/public\/appointments\/:token/);
  }
  expect(written).not.toContain(token);
});

it('never writes who was limited', async () => {
  const body = { kind: 'email', email: 'limited@example.com' };
  const address = '2001:db8:aaaa:bbbb::1';
  for (let time = 0; time < 7; time++) {
    const response = await api
      .call('post', '/public/auth-attempts')
      .set('x-visitor-address', address)
      .send(body);
    await linesOf(idOf(response));
  }
  expect(written).toContain('"status":429');
  expect(written).not.toMatch(/2001:db8|limited@example/);
});
