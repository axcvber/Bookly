import type { Database } from '@bookly/db';
import { policiesSchema, type Policies } from '@bookly/shared';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';

export async function getPolicies(db: Database, tenantId: string): Promise<Policies> {
  const tenant = await db.withTenant(tenantId, (tx) =>
    tx.tenant.findUnique({ where: { id: tenantId } }),
  );
  return toPolicies(tenant);
}

export async function setPolicies(
  db: Database,
  { tenantId, userId }: Actor,
  input: Policies,
): Promise<Policies> {
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = toPolicies(await tx.tenant.findUnique({ where: { id: tenantId } }));
    const names = Object.keys(input) as (keyof Policies)[];
    const fields = names.filter((name) => input[name] !== before[name]);
    if (fields.length === 0) return before;
    const after = await tx.tenant.update({ where: { id: tenantId }, data: input });
    await tx.auditLogEntry.create({
      data: {
        ...{ tenantId, actor: `user:${userId}`, action: 'business.policies_changed' },
        ...{ target: `tenant:${tenantId}`, data: { fields } },
      },
    });
    return toPolicies(after);
  });
}

/** Picks the policies out of the row. The database only keeps valid ones. */
function toPolicies(tenant: object | null): Policies {
  if (!tenant) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return policiesSchema.parse(tenant);
}
