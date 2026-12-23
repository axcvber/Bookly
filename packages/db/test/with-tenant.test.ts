import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { databaseFrom } from '../src/database.js';
import { connect, db, disconnect, env, migrator } from './clients.js';

const a = randomUUID();
const b = randomUUID();

const tenant = (id: string) => ({
  id,
  name: 'Test',
  slug: `test-${id}`,
  timezone: 'Europe/Copenhagen',
  currency: 'EUR',
});

const entry = (tenantId: string, action: string) => ({
  tenantId,
  actor: 'test',
  action,
  target: 'test',
});

// This is also how the app creates a business: a new ID, then withTenant().
beforeAll(async () => {
  for (const id of [a, b]) {
    await db.withTenant(id, (tx) => tx.tenant.create({ data: tenant(id) }));
  }
});

afterAll(async () => {
  await migrator.tenant.deleteMany({ where: { id: { in: [a, b] } } });
  await disconnect();
});

describe('withTenant', () => {
  it('keeps tenants apart while they share connections', async () => {
    const calls = Array.from({ length: 50 }, (_, index) => (index % 2 ? a : b));
    const seen = await Promise.all(
      calls.map((id) =>
        db.withTenant(id, async (tx) => {
          const before = await tx.tenant.findMany();
          await tx.$queryRaw`select 1 from pg_sleep(0.005)`;
          const after = await tx.tenant.findMany();
          return [...before, ...after].map((row) => row.id);
        }),
      ),
    );
    expect(seen).toEqual(calls.map((id) => [id, id]));
  });

  it('does not leave the tenant on the connection', async () => {
    // One connection, so the query afterwards certainly reuses it.
    const client = connect(env('DATABASE_URL'), 1);
    await databaseFrom(client).withTenant(a, (tx) => tx.tenant.findMany());

    expect(await client.$queryRaw`select current_setting('app.tenant_id', true) as id`).toEqual([
      { id: '' },
    ]);
    expect(await client.tenant.findMany()).toEqual([]);
    await client.$disconnect();
  });

  it('rolls everything back when the callback throws', async () => {
    const failing = db.withTenant(a, async (tx) => {
      await tx.auditLogEntry.create({ data: entry(a, 'rolled-back') });
      throw new Error('stop');
    });
    await expect(failing).rejects.toThrow('stop');

    const saved = await db.withTenant(a, (tx) =>
      tx.auditLogEntry.findMany({ where: { action: 'rolled-back' } }),
    );
    expect(saved).toEqual([]);
  });

  it('refuses to be nested, and works again afterwards', async () => {
    const nested = db.withTenant(a, () => db.withTenant(b, (tx) => tx.tenant.findMany()));
    await expect(nested).rejects.toThrow(/cannot be nested/);

    expect(await db.withTenant(b, (tx) => tx.tenant.count())).toBe(1);
  });

  it.each(['', 'not-a-uuid', `${a}' or true --`])('refuses the tenant ID "%s"', async (id) => {
    const run = vi.fn();
    await expect(db.withTenant(id, run)).rejects.toThrow(/UUID/);
    expect(run).not.toHaveBeenCalled();
  });
});
