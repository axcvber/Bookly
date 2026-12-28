import type { Database, TenantTx } from '@bookly/db';
import type { CustomerSearchResponse } from '@bookly/shared';
import type { Actor } from './members.js';
import { findViewer, type Viewer } from './viewer.js';

const MAX_RESULTS = 8;

interface CustomerQuery {
  tenantId: string;
  viewer: Viewer;
  /** Empty for everyone. */
  query: string;
  offset?: number;
  limit: number;
}

interface FoundCustomer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

/**
 * Saved customers whose name, phone or email has this text, by name. People with the
 * role staff only find who had an appointment with them, and never search emails.
 */
export function matchCustomers(
  tx: TenantTx,
  { tenantId, viewer, query, offset = 0, limit }: CustomerQuery,
): Promise<FoundCustomer[]> {
  const { isManager, own = null } = viewer;
  const text = query.toLowerCase();
  // Phones are saved as they were typed, with spaces in different places.
  const digits = /^[+\d\s()./-]+$/.test(query) ? query.replace(/\D/g, '') : '';
  // position() instead of LIKE, where % and _ would have a meaning.
  return tx.$queryRaw<FoundCustomer[]>`
    select c.id, c.name, c.phone, c.email
    from app.customers c
    where c.tenant_id = ${tenantId}::uuid and c.erased_at is null
      and (
        position(${text} in lower(c.name)) > 0
        or (${isManager}::boolean and position(${text} in c.email) > 0)
        or (length(${digits}) >= 2
          and position(${digits} in regexp_replace(c.phone, '[^0-9]', '', 'g')) > 0)
      )
      and (${isManager}::boolean or exists (
        select 1 from app.appointments a
        where a.tenant_id = c.tenant_id and a.customer_id = c.id
          and a.staff_id = ${own}::uuid
      ))
    order by lower(c.name), c.id
    limit ${limit} offset ${offset}`;
}

/** The first ones, for the form of a new appointment. Staff never see an email. */
export async function searchCustomers(
  db: Database,
  actor: Actor,
  query: string,
): Promise<CustomerSearchResponse['customers']> {
  const { tenantId } = actor;
  return db.withTenant(tenantId, async (tx) => {
    const viewer = await findViewer(tx, actor);
    const found = await matchCustomers(tx, { tenantId, viewer, query, limit: MAX_RESULTS });
    return found.map(({ email, ...customer }) => ({
      ...customer,
      ...(viewer.isManager && { email }),
    }));
  });
}
