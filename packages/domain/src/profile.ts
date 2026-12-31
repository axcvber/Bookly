import { randomUUID } from 'node:crypto';
import { isUniqueViolation, type Database, type TenantTx } from '@bookly/db';
import {
  imageLimits,
  type ImageKind,
  type ProfileResponse,
  type UpdateProfileInput,
} from '@bookly/shared';
import { DomainError } from './errors.js';
import { readImage, type ImageInfo } from './image.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';
import { convertPrices } from './services.js';

export type Profile = Omit<ProfileResponse, 'logoUrl' | 'coverUrl'> & {
  logoKey: string | null;
  coverKey: string | null;
};

const columns = { logo: 'logoKey', cover: 'coverKey' } as const;

export async function getProfile(db: Database, tenantId: string): Promise<Profile> {
  const tenant = await db.withTenant(tenantId, (tx) =>
    tx.tenant.findUnique({ where: { id: tenantId } }),
  );
  if (!tenant) throw notFound();
  return toProfile(tenant);
}

export async function updateProfile(
  db: Database,
  actor: Actor & { now: Date },
  input: UpdateProfileInput,
): Promise<Profile> {
  const { tenantId } = actor;
  try {
    return await db.withTenant(tenantId, async (tx) => {
      const before = await lockProfile(tx, tenantId);
      const names = Object.keys(input) as (keyof UpdateProfileInput)[];
      const changed = names.filter((name) => input[name] !== before[name]);
      if (changed.length === 0) return before;
      if (changed.includes('timezone')) await assertNothingUpcoming(tx, actor);
      if (changed.includes('country')) await assertNoPaymentAccount(tx, tenantId);
      const after = await tx.tenant.update({ where: { id: tenantId }, data: input });
      await audit(tx, actor, 'business.profile_changed', { fields: changed });
      if (changed.includes('currency')) {
        const change = { from: before.currency, to: after.currency };
        const converted = await convertPrices(tx, tenantId, change.from, change.to);
        await audit(tx, actor, 'business.currency_changed', { ...change, ...converted });
      }
      return toProfile(after);
    });
  } catch (error) {
    // RLS hides other businesses, so trying is the only way to find out.
    if (!isUniqueViolation(error)) throw error;
    throw new DomainError('SLUG_TAKEN', 'Another business already uses this address.');
  }
}

/** In another time zone, the time that customers were told would no longer be right. */
async function assertNothingUpcoming(
  tx: TenantTx,
  { tenantId, now }: { tenantId: string; now: Date },
): Promise<void> {
  const upcoming = await tx.appointment.findFirst({
    where: { tenantId, status: { in: ['held', 'confirmed'] }, endsAt: { gt: now } },
    select: { id: true },
  });
  if (!upcoming) return;
  throw new DomainError(
    'HAS_UPCOMING_APPOINTMENTS',
    'The time zone cannot change while there are upcoming appointments.',
  );
}

/** Stripe keeps the country that an account was made with. */
async function assertNoPaymentAccount(tx: TenantTx, tenantId: string): Promise<void> {
  const connected = await tx.tenant.count({
    where: { id: tenantId, stripeAccountId: { not: null }, stripeAccountStatus: { not: 'closed' } },
  });
  if (connected === 0) return;
  throw new DomainError('COUNTRY_FIXED', 'The country cannot change while Stripe is connected.');
}

/** Refuses anything that is not a PNG or JPEG of a reasonable size. */
export function checkImage(bytes: Uint8Array): ImageInfo {
  const image = readImage(bytes);
  if (!image || Math.max(image.width, image.height) > imageLimits.side) {
    throw new DomainError('IMAGE_NOT_VALID', 'Choose a PNG or JPEG image of up to 4096 pixels.');
  }
  return image;
}

/** A new name for every image, so that browsers can keep each one forever. */
export function newImageKey(
  tenantId: string,
  kind: ImageKind | 'staff',
  { extension }: ImageInfo,
): string {
  return `${tenantId}/${kind}-${randomUUID()}.${extension}`;
}

/** Returns the key of the image that is no longer used, to delete its file. */
export async function setImage(
  db: Database,
  actor: Actor,
  kind: ImageKind,
  key: string | null,
): Promise<{ profile: Profile; unusedKey: string | null }> {
  const { tenantId } = actor;
  const column = columns[kind];
  return db.withTenant(tenantId, async (tx) => {
    const before = await lockProfile(tx, tenantId);
    if (before[column] === key) return { profile: before, unusedKey: null };
    const after = await tx.tenant.update({ where: { id: tenantId }, data: { [column]: key } });
    await audit(tx, actor, `business.${kind}_${key ? 'changed' : 'removed'}`);
    return { profile: toProfile(after), unusedKey: before[column] };
  });
}

/** Two people saving at once run one after another, so no old file is missed. */
async function lockProfile(tx: TenantTx, tenantId: string): Promise<Profile> {
  await lockBusiness(tx, tenantId);
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw notFound();
  return toProfile(tenant);
}

const notFound = () => new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');

/** Which fields changed, but never contact details. */
function audit(
  tx: TenantTx,
  { tenantId, userId }: Actor,
  action: string,
  data: Record<string, string | number | string[]> = {},
) {
  return tx.auditLogEntry.create({
    data: {
      tenantId,
      actor: `user:${userId}`,
      action,
      target: `tenant:${tenantId}`,
      data,
    },
  });
}

function toProfile(tenant: Profile): Profile {
  const { id, name, slug, timezone, currency, accentColor } = tenant;
  const { address, phone, contactEmail, country, logoKey, coverKey } = tenant;
  return {
    ...{ id, name, slug, timezone, currency, accentColor },
    ...{ address, phone, contactEmail, country, logoKey, coverKey },
  };
}
