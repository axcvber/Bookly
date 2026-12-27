import type { Database } from '@bookly/db';
import type { CustomerSearchResponse } from '@bookly/shared';
import type { Actor } from './members.js';
import { findViewer } from './viewer.js';

const MAX_RESULTS = 8;

/**
 * Saved customers whose name, phone or email has this text. People with the role
 * staff only find who had an appointment with them, and never see or search emails.
 */
export async function searchCustomers(
  db: Database,
  actor: Actor,
  query: string,
): Promise<CustomerSearchResponse['customers']> {
  const { tenantId } = actor;
  const text = query.toLowerCase();
  // Phones are saved as they were typed, with spaces in different places.
  const digits = /^[+\d\s()./-]+$/.test(query) ? query.replace(/\D/g, '') : '';
  return db.withTenant(tenantId, async (tx) => {
    const { isManager, own = null } = await findViewer(tx, actor);
    // position() instead of LIKE, where % and _ would have a meaning.
    const found = await tx.$queryRaw<
      { id: string; name: string; phone: string | null; email: string | null }[]
    >`
      select c.id, c.name, c.phone, c.email
      from app.customers c
      where c.tenant_id = ${tenantId}::uuid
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
      limit ${MAX_RESULTS}`;
    return found.map(({ email, ...customer }) => ({ ...customer, ...(isManager && { email }) }));
  });
}
