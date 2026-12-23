import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../src/generated/client.js';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run pnpm env:setup.`);
  return value;
}

function connect(url: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

/** The role the apps use. Every isolation test runs as this one. */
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
  Promise.all([app.$disconnect(), migrator.$disconnect(), auth.$disconnect()]);

/** Test helper only. The real one, `withTenant()`, comes in step 1.4. */
export function asTenant<T>(
  tenantId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return app.$transaction(async (tx) => {
    await tx.$executeRaw`select set_config('app.tenant_id', ${tenantId}, true)`;
    return run(tx);
  });
}
