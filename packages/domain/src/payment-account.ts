import type { Database, PaymentAccountStatus } from '@bookly/db';
import type { PaymentAccountResponse } from '@bookly/shared';
import { DomainError } from './errors.js';
import { lockBusiness } from './lock.js';
import type { Actor } from './members.js';

// The account of a business at Stripe, which its customers pay into. Whoever calls these
// functions talks to Stripe, before or after them, never in a transaction.

const CONNECTED = 'payments.connected';

/** What Stripe says about an account. */
export interface StripeAccountState {
  id: string;
  isClosed: boolean;
  /** Null until Stripe has decided anything. */
  cardPayments: 'active' | 'pending' | 'restricted' | 'rejected' | 'unsupported' | null;
  payouts: 'active' | 'pending' | 'restricted' | 'rejected' | 'unsupported' | null;
  /** Stripe waits for information, and has set a date or already stopped something. */
  waitsForOwner: boolean;
}

export interface PaymentAccount {
  status: 'none' | PaymentAccountStatus;
  needsAction: boolean;
  /** Only at Stripe is there more about it. */
  accountId: string | null;
  businessName: string;
  country: string | null;
  /** How many were connected so far. Tells a second account from a repeated request. */
  connections: number;
}

/** Whether customers can pay online. Only then may a service ask for it. */
export const isReadyForPayments = ({ status }: Pick<PaymentAccount, 'status'>): boolean =>
  status === 'ready';

/** The same for a business that is already loaded. */
export const takesPayments = ({
  stripeAccountStatus,
}: {
  stripeAccountStatus: PaymentAccountStatus | null;
}): boolean => isReadyForPayments({ status: stripeAccountStatus ?? 'none' });

/** Without an account, or with one that is gone. */
export const canConnect = ({ status }: Pick<PaymentAccount, 'status'>): boolean =>
  status === 'none' || status === 'closed';

export const toPaymentAccountResponse = ({
  status,
  needsAction,
  country,
}: PaymentAccount): PaymentAccountResponse => ({
  ...{ status, needsAction, hasCountry: country !== null },
});

function statusOf(state: StripeAccountState): PaymentAccountStatus {
  const { isClosed, cardPayments, waitsForOwner } = state;
  if (isClosed) return 'closed';
  if (cardPayments === 'active') return 'ready';
  if (cardPayments === 'rejected' || cardPayments === 'unsupported') return 'refused';
  return waitsForOwner || cardPayments === null ? 'incomplete' : 'in_review';
}

function toColumns(state: StripeAccountState, askedAt: Date) {
  const status = statusOf(state);
  // Customers can pay, but the money does not reach the business.
  const isPayoutStopped = state.payouts === 'restricted' || state.payouts === 'rejected';
  return {
    stripeAccountStatus: status,
    stripeNeedsAction:
      status === 'incomplete' || (status === 'ready' && (state.waitsForOwner || isPayoutStopped)),
    stripeCheckedAt: askedAt,
  };
}

export async function getPaymentAccount(db: Database, tenantId: string): Promise<PaymentAccount> {
  const { tenant, connections } = await db.withTenant(tenantId, async (tx) => ({
    tenant: await tx.tenant.findUnique({ where: { id: tenantId } }),
    connections: await tx.auditLogEntry.count({ where: { tenantId, action: CONNECTED } }),
  }));
  if (!tenant) throw new DomainError('BUSINESS_NOT_FOUND', 'This business does not exist.');
  return {
    status: tenant.stripeAccountStatus ?? 'none',
    needsAction: tenant.stripeNeedsAction,
    accountId: tenant.stripeAccountId,
    businessName: tenant.name,
    country: tenant.country,
    connections,
  };
}

/**
 * Connects a new account. If someone else was faster, or changed the country, theirs
 * stays and this one is never used. Returns what counts now.
 */
export async function connectPaymentAccount(
  db: Database,
  { tenantId, userId }: Actor,
  /** What the new account was made from. */
  before: Pick<PaymentAccount, 'accountId' | 'country'>,
  state: StripeAccountState,
  askedAt: Date,
): Promise<PaymentAccount> {
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const { count } = await tx.tenant.updateMany({
      where: { id: tenantId, stripeAccountId: before.accountId, country: before.country },
      data: { stripeAccountId: state.id, ...toColumns(state, askedAt) },
    });
    if (count === 0) return;
    await tx.auditLogEntry.create({
      data: {
        ...{ tenantId, actor: `user:${userId}`, action: CONNECTED },
        ...{ target: `tenant:${tenantId}`, data: { accountId: state.id } },
      },
    });
  });
  return getPaymentAccount(db, tenantId);
}

/**
 * Forgets the account, so that the business can connect another one, for example in the
 * right country. At Stripe it stays, because it belongs to the business. Safe to repeat.
 */
export async function disconnectPaymentAccount(
  db: Database,
  { tenantId, userId }: Actor,
): Promise<PaymentAccount> {
  await db.withTenant(tenantId, async (tx) => {
    await lockBusiness(tx, tenantId);
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant?.stripeAccountId) return;
    await tx.tenant.update({
      where: { id: tenantId },
      data: {
        ...{ stripeAccountId: null, stripeAccountStatus: null },
        ...{ stripeNeedsAction: false, stripeCheckedAt: null },
      },
    });
    await tx.auditLogEntry.create({
      data: {
        ...{ tenantId, actor: `user:${userId}`, action: 'payments.disconnected' },
        ...{ target: `tenant:${tenantId}`, data: { accountId: tenant.stripeAccountId } },
      },
    });
  });
  return getPaymentAccount(db, tenantId);
}

/** Safe to repeat and in any order: an older answer does not replace a newer one. */
export async function savePaymentAccountState(
  db: Database,
  tenantId: string,
  state: StripeAccountState,
  askedAt: Date,
): Promise<void> {
  await db.withTenant(tenantId, (tx) =>
    tx.tenant.updateMany({
      // Not if the business has another account by now.
      where: { id: tenantId, stripeAccountId: state.id, stripeCheckedAt: { lt: askedAt } },
      data: toColumns(state, askedAt),
    }),
  );
}
