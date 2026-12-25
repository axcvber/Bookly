import type { Database, TenantTx } from '@bookly/db';
import {
  currencyDigits,
  MAX_PRICE_MINOR,
  type MoveDirection,
  type SaveServiceInput,
  type ServiceListResponse,
  type ServiceResponse,
} from '@bookly/shared';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import { setStaffOfService } from './assignments.js';
import type { Actor } from './members.js';

const inOrder = [{ position: 'asc' as const }, { id: 'asc' as const }];

/** Everything, including archived services. */
export async function listServices(db: Database, tenantId: string): Promise<ServiceListResponse> {
  return db.withTenant(tenantId, async (tx) => {
    const currency = await currencyOf(tx, tenantId);
    const categories = await tx.serviceCategory.findMany({ where: { tenantId }, orderBy: inOrder });
    const services = await tx.service.findMany({ where: { tenantId }, orderBy: inOrder });
    return {
      currency,
      categories: categories.map(({ id, name }) => ({ id, name })),
      services: services.map(toResponse),
    };
  });
}

export async function createService(
  db: Database,
  actor: Actor,
  { staffIds, ...input }: SaveServiceInput,
): Promise<ServiceResponse> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    const data = await lockAndCheck(tx, tenantId, input);
    const position = await nextPosition(tx, tenantId);
    const service = await tx.service.create({ data: { ...data, tenantId, position } });
    if (staffIds) await setStaffOfService(tx, tenantId, service.id, staffIds);
    await audit(tx, actor, 'service.created', service.id);
    return toResponse(service);
  });
}

export async function updateService(
  db: Database,
  actor: Actor,
  serviceId: string,
  { staffIds, ...input }: SaveServiceInput,
): Promise<ServiceResponse> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    const data = await lockAndCheck(tx, tenantId, input);
    const before = await findService(tx, serviceId);
    const names = Object.keys(data) as (keyof typeof data)[];
    const fields: string[] = names.filter((name) => data[name] !== before[name]);
    if (staffIds && (await setStaffOfService(tx, tenantId, serviceId, staffIds))) {
      fields.push('staff');
    }
    if (fields.length === 0) return toResponse(before);
    const service = await tx.service.update({
      where: { id: serviceId },
      data: {
        ...data,
        // At the end of its new category.
        ...(fields.includes('categoryId') && { position: await nextPosition(tx, tenantId) }),
      },
    });
    await audit(tx, actor, 'service.changed', serviceId, { fields });
    return toResponse(service);
  });
}

/** Changes places with the next one that is not archived. The first and last one stay. */
export async function moveService(
  db: Database,
  actor: Actor,
  serviceId: string,
  direction: MoveDirection,
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const { categoryId, position } = await findService(tx, serviceId);
    const neighbour = await tx.service.findFirst({
      where: { tenantId, categoryId, active: true, position: beyond(position, direction) },
      orderBy: { position: direction === 'up' ? 'desc' : 'asc' },
    });
    if (!neighbour) return;
    await tx.service.update({
      where: { id: serviceId },
      data: { position: neighbour.position },
    });
    await tx.service.update({ where: { id: neighbour.id }, data: { position } });
    await audit(tx, actor, 'service.moved', serviceId, { direction });
  });
}

/** Archives or restores. Safe to repeat. */
export async function setServiceActive(
  db: Database,
  actor: Actor,
  serviceId: string,
  active: boolean,
): Promise<void> {
  const { tenantId } = actor;
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const before = await findService(tx, serviceId);
    if (before.active === active) return;
    await tx.service.update({
      where: { id: serviceId },
      data: { active, ...(active && { position: await nextPosition(tx, tenantId) }) },
    });
    await audit(tx, actor, active ? 'service.restored' : 'service.archived', serviceId);
  });
}

/**
 * Keeps the numbers: 85 euros become 85 yen. Only the minor units change. Call it
 * after lockBusiness, in the transaction that changes the currency. Returns how
 * many prices there are.
 */
export async function convertPrices(
  tx: TenantTx,
  tenantId: string,
  from: string,
  to: string,
): Promise<number> {
  const where = { tenantId, priceMinor: { gt: 0 } };
  const { _count, _max } = await tx.service.aggregate({
    where,
    _count: true,
    _max: { priceMinor: true },
  });
  const shift = currencyDigits(to) - currencyDigits(from);
  if (shift === 0 || _count === 0) return _count;
  if ((_max.priceMinor ?? 0) * 10 ** shift > MAX_PRICE_MINOR) {
    throw new DomainError('PRICE_TOO_HIGH', 'A price would be too high in this currency.');
  }
  await tx.$executeRaw`
    update app.services
    set price_minor = round(price_minor * power(10::numeric, ${shift}::int))::int
    where tenant_id = ${tenantId}::uuid`;
  return _count;
}

/** What the columns of a service become, when the input fits the business. */
async function lockAndCheck(
  tx: TenantTx,
  tenantId: string,
  input: Omit<SaveServiceInput, 'staffIds'>,
) {
  const { currency, ...data } = input;
  await lockBusiness(tx, tenantId);
  if (currency !== (await currencyOf(tx, tenantId))) {
    throw new DomainError('CURRENCY_CHANGED', 'The business now uses another currency.');
  }
  if (data.categoryId && !(await tx.serviceCategory.count({ where: { id: data.categoryId } }))) {
    throw new DomainError('CATEGORY_NOT_FOUND', 'This category does not exist.');
  }
  return data;
}

async function currencyOf(tx: TenantTx, tenantId: string): Promise<string> {
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return tenant.currency;
}

async function findService(tx: TenantTx, id: string) {
  const service = await tx.service.findUnique({ where: { id } });
  if (!service) throw new DomainError('SERVICE_NOT_FOUND', 'This service does not exist.');
  return service;
}

/** After all services, so also at the end of every category. */
async function nextPosition(tx: TenantTx, tenantId: string): Promise<number> {
  const { _max } = await tx.service.aggregate({ where: { tenantId }, _max: { position: true } });
  return (_max.position ?? 0) + 1;
}

export const beyond = (position: number, direction: MoveDirection) =>
  direction === 'up' ? { lt: position } : { gt: position };

function audit(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  action: string,
  serviceId: string,
  data: Record<string, string | string[]> = {},
) {
  return tx.auditLogEntry.create({
    data: { tenantId, actor: `user:${userId}`, action, target: `service:${serviceId}`, data },
  });
}

function toResponse(service: ServiceResponse): ServiceResponse {
  const { id, categoryId, name, description, durationMin } = service;
  const { bufferBeforeMin, bufferAfterMin, priceMinor, active } = service;
  return {
    ...{ id, categoryId, name, description, durationMin },
    ...{ bufferBeforeMin, bufferAfterMin, priceMinor, active },
  };
}
