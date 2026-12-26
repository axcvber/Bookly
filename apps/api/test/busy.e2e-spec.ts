import { randomUUID } from 'node:crypto';
import { createDatabase, type Database } from '@bookly/db';
import { testEnv } from '@bookly/db/testing';
import { Controller, Get, Logger } from '@nestjs/common';
import { Public } from '../src/auth/public.decorator.js';
import { startApi, type TestApi } from './api.js';

/** Has only one connection, and little patience. */
let small: Database;

@Controller('busy')
class BusyController {
  @Public()
  @Get('transaction')
  transaction() {
    return small.withTenant(randomUUID(), () => Promise.resolve({}));
  }

  /** What every request does first, to find out who is asking. */
  @Public()
  @Get('lookup')
  lookup() {
    return small.findMembershipsByUser(randomUUID());
  }
}

let api: TestApi;
beforeAll(async () => {
  small = createDatabase({ url: testEnv('DATABASE_URL'), maxConnections: 1, maxWaitMs: 200 });
  api = await startApi({ controllers: [BusyController] });
});
afterAll(async () => {
  await small.disconnect();
  await api.stop();
});

it.each(['/busy/transaction', '/busy/lookup'])(
  'says that it is busy instead of failing, and recovers: %s',
  async (path) => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    let release = () => {};
    let started = () => {};
    const isTaken = new Promise<void>((resolve) => (started = resolve));
    const holder = small.withTenant(randomUUID(), () => {
      started();
      return new Promise<void>((resolve) => (release = resolve));
    });
    await isTaken;
    const response = await api.call('get', path);
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      ...{ code: 'BUSY', message: 'Too many requests right now. Try again in a moment.' },
    });
    expect(warn).toHaveBeenCalledWith('No free database connection in time');

    release();
    await holder;
    expect((await api.call('get', path)).status).toBe(200);
  },
);
