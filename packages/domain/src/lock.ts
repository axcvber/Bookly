import type { TenantTx } from '@bookly/db';

/**
 * Makes changes within one business run one after another. Read everything the
 * change depends on after this, so that the rules see the latest state.
 */
export async function lockBusiness(tx: TenantTx, tenantId: string): Promise<void> {
  await tx.$queryRaw`select id from app.tenants where id = ${tenantId}::uuid for no key update`;
}
