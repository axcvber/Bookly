import { randomBytes, randomUUID } from 'node:crypto';
import { isUniqueViolation, type Database } from '@bookly/db';
import type { BusinessResponse, CreateBusinessInput } from '@bookly/shared';
import { slugify } from './slug.js';

/** Files are named by their key. Only the API knows their address. */
export type Business = Omit<BusinessResponse, 'logoUrl'> & { logoKey: string | null };

/** Must come from a verified login with a confirmed email address. */
export interface VerifiedUser {
  id: string;
  email: string;
}

const SLUG_ATTEMPTS = 5;

/** Creates a business with the user as its owner. */
export async function createBusiness(
  db: Database,
  user: VerifiedUser,
  input: CreateBusinessInput,
  /** Must be new. */
  id: string = randomUUID(),
): Promise<Business> {
  const base = slugify(input.name);

  for (let attempt = 1; ; attempt++) {
    const slug = attempt === 1 ? base : `${base}-${randomBytes(3).toString('hex')}`;
    try {
      return await db.withTenant(id, async (tx) => {
        const tenant = await tx.tenant.create({ data: { id, slug, ...input } });
        await tx.membership.create({
          data: { tenantId: id, userId: user.id, email: user.email.toLowerCase(), role: 'owner' },
        });
        await tx.auditLogEntry.create({
          data: {
            tenantId: id,
            actor: `user:${user.id}`,
            action: 'business.created',
            target: `tenant:${id}`,
          },
        });
        const { name, timezone, currency } = tenant;
        return { id, name, slug, timezone, currency, logoKey: null, role: 'owner' };
      });
    } catch (error) {
      // Only the slug can clash, because the ID is new. RLS hides other
      // businesses, so trying is the only way to find out.
      if (!isUniqueViolation(error) || attempt === SLUG_ATTEMPTS) throw error;
    }
  }
}

/** `userId` must come from a verified login. */
export async function listBusinesses(db: Database, userId: string): Promise<Business[]> {
  const memberships = await db.findMembershipsByUser(userId);
  const businesses = await Promise.all(
    memberships.map(({ tenantId, role }) =>
      db.withTenant(tenantId, async (tx) => {
        const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
        if (!tenant) return [];
        const { id, name, slug, timezone, currency, logoKey } = tenant;
        return [{ id, name, slug, timezone, currency, logoKey, role }];
      }),
    ),
  );
  return businesses.flat();
}
