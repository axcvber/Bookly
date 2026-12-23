import { PrismaPg } from '@prisma/adapter-pg';
import { createDatabase } from '../src/index.js';
import { PrismaClient } from '../src/generated/client.js';

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run pnpm env:setup.`);
  return value;
}

export function connect(url: string, max = 10): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max }) });
}

/** What the apps use. A small pool makes tests share connections. */
export const db = createDatabase({ url: env('DATABASE_URL'), maxConnections: 3 });

/** The same role without withTenant(), to test what happens when it is skipped. */
export const app = connect(env('DATABASE_URL'));

/** Owns the tables, so it can clean up after the tests. */
export const migrator = connect(env('MIGRATION_DATABASE_URL'));

/** Stands in for Supabase Auth, which creates and deletes users. */
const adminUrl = new URL(env('MIGRATION_DATABASE_URL'));
adminUrl.username = 'postgres';
adminUrl.password = env('POSTGRES_PASSWORD');
adminUrl.search = '';
export const auth = connect(adminUrl.toString());

export const disconnect = () =>
  Promise.all([db.disconnect(), app.$disconnect(), migrator.$disconnect(), auth.$disconnect()]);
