import type { Database } from '@bookly/db';
import type { Reminders } from '@bookly/shared';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';

/** The earliest comes first. */
const inOrder = (offsets: number[]) => offsets.toSorted((a, b) => b - a);

export async function getReminders(db: Database, tenantId: string): Promise<Reminders> {
  const tenant = await db.withTenant(tenantId, (tx) =>
    tx.tenant.findUnique({ where: { id: tenantId } }),
  );
  if (!tenant) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return { offsetsMin: inOrder(tenant.reminderOffsetsMin) };
}

/** For new and moved appointments. Reminders that are already planned stay. */
export async function setReminders(
  db: Database,
  { tenantId, userId }: Actor,
  input: Reminders,
): Promise<Reminders> {
  const offsetsMin = inOrder(input.offsetsMin);
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    if (inOrder(before.reminderOffsetsMin).join() === offsetsMin.join()) return { offsetsMin };
    await tx.tenant.update({
      where: { id: tenantId },
      data: { reminderOffsetsMin: offsetsMin },
    });
    await tx.auditLogEntry.create({
      data: {
        ...{ tenantId, actor: `user:${userId}`, action: 'business.reminders_changed' },
        ...{ target: `tenant:${tenantId}`, data: { offsetsMin } },
      },
    });
    return { offsetsMin };
  });
}
