import { afterEach, expect, it, vi } from 'vitest';
import { log } from './log';
import { logRequestError } from './log-request-error';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const requestId = 'b1f7c1de-3c8b-4c53-9d4b-0f4f3f1f2a11';

it('logs an error of a page without its text, its address or its cookies', () => {
  vi.stubEnv('NODE_ENV', 'production');
  const write = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const error = Object.assign(new Error('maren@example.com is wrong'), { digest: '12345' });
  logRequestError(
    error,
    {
      path: '/invite/secret-token?x=secret-token',
      method: 'GET',
      headers: { 'x-request-id': requestId, cookie: 'secret-token' },
    },
    {
      routerKind: 'App Router',
      routePath: '/invite/[token]',
      routeType: 'render',
      renderSource: 'react-server-components',
      revalidateReason: undefined,
    },
  );
  const line = String(write.mock.calls[0]?.[0]);
  expect(JSON.parse(line)).toMatchObject({
    level: 'error',
    error: 'Error',
    reference: '12345',
    route: '/invite/[token]',
    requestId,
  });
  expect(line).not.toMatch(/secret-token|maren/);
});

it('writes one line of JSON in production', () => {
  vi.stubEnv('NODE_ENV', 'production');
  const write = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  log('info', 'Two\nlines', { code: 'X' });
  const line = String(write.mock.calls[0]?.[0]);
  expect(line).not.toContain('\n');
  expect(JSON.parse(line)).toMatchObject({ level: 'info', message: 'Two\nlines', code: 'X' });
});
