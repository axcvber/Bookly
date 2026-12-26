// Demos for people who want to try Bookly:
//   pnpm demo issue "Jane Doe" [--days 7]   a business with three accounts, printed once
//   pnpm demo list
//   pnpm demo revoke "Jane Doe"             deletes all of it
// On the server, see infra/dokploy/README.md. There, `watch` keeps running and
// deletes expired demos.
import { parseArgs } from 'node:util';
import { createDatabase } from '@bookly/db';
import { openAdminDatabase } from '@bookly/db/admin';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FilesService } from '../files/files.service.js';
import { AppLogger } from '../logging/app-logger.js';
import { Accounts } from './accounts.js';
import {
  deleteExpiredDemos,
  DemoError,
  issueDemo,
  revokeDemo,
  type DemoServices,
} from './demos.js';
import { validateDemoEnv } from './env.js';

const USAGE = 'Usage: issue "<name>" [--days <number>] | list | revoke "<name>"';
const HOUR = 60 * 60 * 1000;

const writeDay = (date: Date) => date.toLocaleDateString('en-GB', { dateStyle: 'long' });

async function main(): Promise<void> {
  const { command, name, days } = readArgs();
  const env = validateDemoEnv(process.env);
  const services: DemoServices = {
    db: createDatabase({ url: env.DATABASE_URL, maxConnections: 2 }),
    admin: openAdminDatabase(env.MIGRATION_DATABASE_URL),
    accounts: new Accounts(env),
    files: new FilesService(new ConfigService()),
    linkSecret: env.BOOKING_LINK_SECRET,
  };
  try {
    if (command === 'watch') return await watch(services);
    if (command === 'list') return await list(services);
    if (name === undefined) throw new DemoError(USAGE);
    if (command === 'issue') return await issue(services, env.WEB_URL, name, days);
    if (command !== 'revoke') throw new DemoError(USAGE);
    await revokeDemo(services, name);
    console.log(`Deleted the demo for ${name}, with its business, images and accounts.`);
  } finally {
    services.files.onApplicationShutdown();
    await Promise.all([services.db.disconnect(), services.admin.disconnect()]);
  }
}

function readArgs() {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options: { days: { type: 'string' } },
    });
    const [command, name, ...rest] = positionals;
    // Most likely a name without quotes.
    if (rest.length > 0) throw new DemoError(USAGE);
    return { command, name, days: values.days === undefined ? undefined : Number(values.days) };
  } catch {
    throw new DemoError(USAGE);
  }
}

async function issue(services: DemoServices, address: string, name: string, days?: number) {
  const { demo, slug, logins } = await issueDemo(services, {
    ...{ name, now: new Date() },
    ...(days !== undefined && { days }),
  });
  const line = (label: string, { email, password }: { email: string; password: string }) =>
    `  ${label.padEnd(9)} ${email}   ${password}`;
  console.log(
    [
      '',
      `Bookly demo for ${demo.name}, until ${writeDay(demo.expiresAt)}`,
      `  Address:  ${address}`,
      `  Booking:  ${new URL(`/b/${slug}`, address).toString()}`,
      line('Owner:', logins.owner),
      line('Admin:', logins.admin),
      line('Staff:', logins.staff),
      '',
      'The passwords are not stored, so copy this now.',
    ].join('\n'),
  );
}

async function list({ admin }: DemoServices) {
  const demos = await admin.listDemos();
  if (demos.length === 0) {
    console.log('There are no demos.');
    return;
  }
  const now = new Date();
  console.table(
    demos.map(({ name, createdAt, expiresAt }) => ({
      name,
      created: writeDay(createdAt),
      expires: expiresAt <= now ? 'expired' : writeDay(expiresAt),
    })),
  );
}

/** Until Docker stops it. */
async function watch(services: DemoServices) {
  Logger.overrideLogger(new AppLogger({ json: process.env['NODE_ENV'] === 'production' }));
  const logger = new Logger('Demos');
  const stop = new AbortController();
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => stop.abort());
  logger.log('Deleting expired demos every hour');
  while (!stop.signal.aborted) {
    try {
      const { deleted, failed } = await deleteExpiredDemos(services, new Date());
      if (deleted > 0) logger.log(`Deleted expired demos: ${deleted}`);
      if (failed > 0) logger.error(`Expired demos that could not be deleted: ${failed}`);
    } catch (error) {
      // For example while the database restarts. Only the name, as in the API.
      logger.error(`Could not look for expired demos: ${(error as Error).name}`);
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, HOUR);
      stop.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof DemoError ? error.message : error);
  process.exitCode = 1;
}
