// For tests only: `@bookly/db/testing`. It needs the owner and admin passwords,
// which the apps never have, so it cannot work in production code.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { createDatabase, type Database } from './database.js';
import { PrismaClient } from './generated/client.js';
import type { AppointmentStatus } from './generated/enums.js';

/** Loads the local .env files. CI sets the variables itself. */
export function loadTestEnv(): void {
  const root = `${import.meta.dirname}/../../..`;
  for (const file of [`${root}/.env`, `${root}/infra/local/.env`]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
}

export function testEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run pnpm env:setup.`);
  return value;
}

export interface TestDatabase {
  /** What the apps use, as bookly_app. */
  db: Database;
  createUser: () => Promise<string>;
  /** Deletes these users and every business they belong to. */
  cleanUp: (userIds: string[]) => Promise<void>;
}

export function openTestDatabase(): TestDatabase {
  const connect = (url: string) =>
    new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 2 }) });

  const db = createDatabase({ url: testEnv('DATABASE_URL') });
  const owner = connect(testEnv('MIGRATION_DATABASE_URL'));
  const adminUrl = new URL(testEnv('MIGRATION_DATABASE_URL'));
  adminUrl.username = 'postgres';
  adminUrl.password = testEnv('POSTGRES_PASSWORD');
  adminUrl.search = '';
  const admin = connect(adminUrl.toString());

  return {
    db,
    async createUser() {
      const id = randomUUID();
      await admin.$executeRaw`insert into auth.users (id) values (${id}::uuid)`;
      return id;
    },
    async cleanUp(userIds) {
      await owner.tenant.deleteMany({
        where: { memberships: { some: { userId: { in: userIds } } } },
      });
      await admin.$executeRaw`delete from auth.users where id = any(${userIds}::uuid[])`;
      await Promise.all([db.disconnect(), owner.$disconnect(), admin.$disconnect()]);
    },
  };
}

export interface TestAppointment {
  tenantId: string;
  staffId: string;
  status?: AppointmentStatus;
  startsAt: Date;
  endsAt: Date;
}

/** An appointment for a new service and customer, past all rules except the database's. */
export function addTestAppointment(
  db: Database,
  { tenantId, staffId, status = 'confirmed', startsAt, endsAt }: TestAppointment,
): Promise<{ id: string }> {
  return db.withTenant(tenantId, async (tx) => {
    const service = await tx.service.create({
      data: { tenantId, name: 'Haircut', durationMin: 45, priceMinor: 8500, position: 1 },
    });
    const customer = await tx.customer.create({ data: { tenantId, name: 'Freja' } });
    return tx.appointment.create({
      data: {
        ...{ tenantId, staffId, serviceId: service.id, customerId: customer.id },
        ...{ status, source: 'dashboard', startsAt, endsAt, blockedFrom: startsAt },
        ...{ blockedTo: endsAt, holdExpiresAt: status === 'held' ? endsAt : null },
        ...{ priceMinor: 8500, currency: 'EUR', policySnapshot: {}, idempotencyKey: randomUUID() },
      },
      select: { id: true },
    });
  });
}
