import { randomBytes, randomUUID } from 'node:crypto';
import { isUniqueViolation, type Database } from '@bookly/db';
import type { AdminDatabase, DemoRecord } from '@bookly/db/admin';
import { slugify } from '@bookly/domain';
import { DEMO_EMAIL_DOMAIN } from '@bookly/shared';
import type { FilesService } from '../files/files.service.js';
import type { Accounts, NewAccount } from './accounts.js';
import { createSampleBusiness, type DemoRole } from './sample-business.js';

export const DEFAULT_DAYS = 7;
export const MAX_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

const roles = ['owner', 'admin', 'staff'] as const;

export interface DemoServices {
  db: Database;
  admin: AdminDatabase;
  accounts: Accounts;
  files: FilesService;
  /** BOOKING_LINK_SECRET */
  linkSecret: string;
}

/** The message is for the person who typed the command. */
export class DemoError extends Error {
  override name = 'DemoError';
}

/** Returns the passwords, which are stored nowhere. Do not log them. */
export async function issueDemo(
  services: DemoServices,
  { name: rawName, days = DEFAULT_DAYS, now }: { name: string; days?: number; now: Date },
): Promise<{ demo: DemoRecord; slug: string; logins: Record<DemoRole, NewAccount> }> {
  const name = rawName.trim();
  if (!name || name.length > 80) throw new DemoError('Give a name of up to 80 characters.');
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    throw new DemoError(`--days has to be a whole number from 1 to ${MAX_DAYS}.`);
  }

  const suffix = `${slugify(name).slice(0, 30)}-${randomBytes(3).toString('hex')}`;
  const login = (role: DemoRole): NewAccount => ({
    id: randomUUID(),
    email: `${role}.${suffix}@${DEMO_EMAIL_DOMAIN}`,
    password: randomBytes(12).toString('base64url'),
  });
  const logins = { owner: login('owner'), admin: login('admin'), staff: login('staff') };

  // First, so that everything can be deleted wherever the rest stops.
  const demo = await record(services.admin, {
    name,
    tenantId: randomUUID(),
    userIds: roles.map((role) => logins[role].id),
    expiresAt: new Date(now.getTime() + days * DAY),
  });
  try {
    for (const role of roles) await services.accounts.create(logins[role]);
    const { slug } = await createSampleBusiness(services, {
      ...{ id: demo.tenantId, people: logins, now },
    });
    return { demo, slug, logins };
  } catch (error) {
    await deleteDemo(services, demo);
    throw error;
  }
}

export async function revokeDemo(services: DemoServices, rawName: string): Promise<void> {
  const name = rawName.trim();
  const demo = (await services.admin.listDemos()).find((item) => item.name === name);
  if (!demo) throw new DemoError(`There is no demo for "${name}".`);
  await deleteDemo(services, demo);
}

/** One that fails does not stop the others. It is tried again next time. */
export async function deleteExpiredDemos(
  services: DemoServices,
  now: Date,
): Promise<{ deleted: number; failed: number }> {
  const expired = (await services.admin.listDemos()).filter(({ expiresAt }) => expiresAt <= now);
  let failed = 0;
  for (const demo of expired) {
    try {
      await deleteDemo(services, demo);
    } catch {
      failed++;
    }
  }
  return { deleted: expired.length - failed, failed };
}

/** Every step is safe to repeat. The record goes last, so nothing is forgotten. */
async function deleteDemo({ admin, accounts, files }: DemoServices, demo: DemoRecord) {
  const businesses = await admin.businessesOf(demo);
  await admin.deleteBusinesses(businesses.map(({ id }) => id));
  for (const key of businesses.flatMap((business) => business.files)) await files.remove(key);
  for (const id of demo.userIds) await accounts.remove(id);
  await admin.removeDemo(demo.id);
}

async function record(admin: AdminDatabase, demo: Omit<DemoRecord, 'id' | 'createdAt'>) {
  try {
    return await admin.addDemo(demo);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    throw new DemoError(`There already is a demo for "${demo.name}". Revoke it first.`);
  }
}
