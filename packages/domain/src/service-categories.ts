import type { Database, TenantTx } from '@bookly/db';
import type { MoveDirection, ServiceCategoryResponse } from '@bookly/shared';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';
import { beyond } from './services.js';

export async function createServiceCategory(
  db: Database,
  actor: Actor,
  name: string,
): Promise<ServiceCategoryResponse> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const { _max } = await tx.serviceCategory.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    const { id } = await tx.serviceCategory.create({
      data: { tenantId, name, position: (_max.position ?? 0) + 1 },
    });
    await audit(tx, actor, 'service_category.created', id);
    return { id, name };
  });
}

export async function renameServiceCategory(
  db: Database,
  actor: Actor,
  id: string,
  name: string,
): Promise<ServiceCategoryResponse> {
  return db.withTenant(actor.tenantId, async (tx) => {
    await lockBusiness(tx, actor.tenantId);
    const before = await findCategory(tx, id);
    if (before.name !== name) {
      await tx.serviceCategory.update({ where: { id }, data: { name } });
      await audit(tx, actor, 'service_category.renamed', id);
    }
    return { id, name };
  });
}

/** The first and last one stay where they are. */
export async function moveServiceCategory(
  db: Database,
  actor: Actor,
  id: string,
  direction: MoveDirection,
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const { position } = await findCategory(tx, id);
    const neighbour = await tx.serviceCategory.findFirst({
      where: { tenantId, position: beyond(position, direction) },
      orderBy: { position: direction === 'up' ? 'desc' : 'asc' },
    });
    if (!neighbour) return;
    await tx.serviceCategory.update({ where: { id }, data: { position: neighbour.position } });
    await tx.serviceCategory.update({ where: { id: neighbour.id }, data: { position } });
    await audit(tx, actor, 'service_category.moved', id, { direction });
  });
}

/** Its services stay, without a category, after the ones that already had none. */
export async function deleteServiceCategory(db: Database, actor: Actor, id: string): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    await findCategory(tx, id);
    const { _max } = await tx.service.aggregate({ where: { tenantId }, _max: { position: true } });
    await tx.service.updateMany({
      where: { tenantId, categoryId: id },
      // Adding the same number to each keeps their order.
      data: { categoryId: null, position: { increment: _max.position ?? 0 } },
    });
    await tx.serviceCategory.delete({ where: { id } });
    await audit(tx, actor, 'service_category.deleted', id);
  });
}

async function findCategory(tx: TenantTx, id: string) {
  const category = await tx.serviceCategory.findUnique({ where: { id } });
  if (!category) throw new DomainError('CATEGORY_NOT_FOUND', 'This category does not exist.');
  return category;
}

function audit(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  action: string,
  id: string,
  data: Record<string, string> = {},
) {
  return tx.auditLogEntry.create({
    data: { tenantId, actor: `user:${userId}`, action, target: `service_category:${id}`, data },
  });
}
