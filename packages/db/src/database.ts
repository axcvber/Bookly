import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from './generated/client.js';
import type { MemberRole, StripeEventSource } from './generated/enums.js';

/** What code inside `withTenant()` can use. RLS limits it to one tenant. */
export type TenantTx = Omit<
  Prisma.TransactionClient,
  // These take plain strings, which invites SQL injection.
  | '$queryRawUnsafe'
  | '$executeRawUnsafe'
  // Belongs to no tenant. It has its own functions below.
  | 'stripeEvent'
>;

export interface DatabaseOptions {
  /** Must connect as bookly_app: RLS does not apply to the table owner. */
  url: string;
  /** Default: 10 */
  maxConnections?: number;
  /** How long to wait for a free connection before giving up. Default: 5 seconds */
  maxWaitMs?: number;
}

export interface UserMembership {
  tenantId: string;
  role: MemberRole;
}

export interface InvitationRef {
  invitationId: string;
  tenantId: string;
}

export interface AppointmentRef {
  appointmentId: string;
  tenantId: string;
}

export interface NotificationRef {
  notificationId: string;
  tenantId: string;
}

export interface StripeEventRef {
  /** Stripe's */
  id: string;
  source: StripeEventSource;
  type: string;
  accountId: string | null;
  objectId: string | null;
}

export interface ClaimedStripeEvent extends StripeEventRef {
  /** Which attempt this is. Finishing needs it. */
  attempt: number;
}

export type StripeEventResult =
  | { status: 'processed' | 'ignored'; processedAt: Date }
  | { status: 'pending'; nextAttemptAt: Date; errorCode: string }
  | { status: 'failed'; errorCode: string };

export interface Database {
  /**
   * Runs `fn` in a transaction that sees and changes only this tenant's rows.
   * Everything rolls back if `fn` throws. Never call an external service in it.
   */
  withTenant<T>(tenantId: string, fn: (tx: TenantTx) => Promise<T>): Promise<T>;

  findTenantIdBySlug(slug: string): Promise<string | null>;

  /** `userId` must come from a verified login, never from the request. */
  findMembershipsByUser(userId: string): Promise<UserMembership[]>;

  /** Also finds expired and used invitations: check both before accepting. */
  findInvitationByTokenHash(tokenHash: string): Promise<InvitationRef | null>;

  /** The account must come from a verified webhook. */
  findTenantIdByStripeAccount(accountId: string): Promise<string | null>;

  /** In every state, also cancelled ones. */
  findAppointmentByManageTokenHash(tokenHash: string): Promise<AppointmentRef | null>;

  /** Holds that ran out and confirmed appointments that ended, of every business. */
  findDueAppointments(now: Date, limit: number): Promise<AppointmentRef[]>;

  /** What has to be sent by now, of every business. The longest wait comes first. */
  findDueNotifications(now: Date, limit: number): Promise<NotificationRef[]>;

  /**
   * False if it is already known, unless it had failed: then it starts again.
   * The event must come from a verified webhook.
   */
  saveStripeEvent(event: StripeEventRef, now: Date): Promise<boolean>;

  /** Takes an event that is due, so that nobody else has it before `until`. */
  claimStripeEvent(id: string, now: Date, until: Date): Promise<ClaimedStripeEvent | null>;

  /** False if someone else took over in the meantime. */
  finishStripeEvent(
    claimed: Pick<ClaimedStripeEvent, 'id' | 'attempt'>,
    result: StripeEventResult,
  ): Promise<boolean>;

  /** The IDs of what has to be processed by now. The longest wait comes first. */
  findDueStripeEvents(now: Date, limit: number): Promise<string[]>;

  disconnect(): Promise<void>;
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createDatabase({
  url,
  maxConnections = 10,
  maxWaitMs = 5000,
}: DatabaseOptions): Database {
  const adapter = new PrismaPg({
    ...{ connectionString: url, max: maxConnections, connectionTimeoutMillis: maxWaitMs },
  });
  // Prisma has its own limit for transactions. The one above is for everything else.
  // The web app waits for ten seconds, so there is time left for an answer.
  const transactionOptions = { maxWait: maxWaitMs, timeout: 5000 };
  return databaseFrom(new PrismaClient({ adapter, transactionOptions }));
}

/** Not exported from the package. Tests use it to watch the connection itself. */
export function databaseFrom(prisma: PrismaClient): Database {
  const running = new AsyncLocalStorage<{ active: boolean }>();

  return {
    async withTenant(tenantId, fn) {
      if (!uuid.test(tenantId)) throw new Error('withTenant() needs a tenant ID that is a UUID');
      // An inner call would wait for a second connection while holding the first,
      // which can use up the pool and freeze the app under load.
      if (running.getStore()?.active) {
        throw new Error('withTenant() cannot be nested: pass the existing tx instead');
      }

      const state = { active: true };
      try {
        return await running.run(state, () =>
          prisma.$transaction(async (tx) => {
            // `true` ends the setting with the transaction, so the next user of
            // this connection does not inherit the tenant.
            await tx.$executeRaw`select set_config('app.tenant_id', ${tenantId}, true)`;
            return fn(tx);
          }),
        );
      } finally {
        state.active = false;
      }
    },

    async findTenantIdBySlug(slug) {
      const [row] = await prisma.$queryRaw<{ id: string | null }[]>`
        select app.find_tenant_id_by_slug(${slug}) as id`;
      return row?.id ?? null;
    },

    findMembershipsByUser(userId) {
      return prisma.$queryRaw<UserMembership[]>`
        select tenant_id as "tenantId", role
        from app.find_memberships_by_user(${userId}::uuid)`;
    },

    async findInvitationByTokenHash(tokenHash) {
      const [row] = await prisma.$queryRaw<InvitationRef[]>`
        select invitation_id as "invitationId", tenant_id as "tenantId"
        from app.find_invitation_by_token_hash(${tokenHash})`;
      return row ?? null;
    },

    async findAppointmentByManageTokenHash(tokenHash) {
      const [row] = await prisma.$queryRaw<AppointmentRef[]>`
        select appointment_id as "appointmentId", tenant_id as "tenantId"
        from app.find_appointment_by_manage_token_hash(${tokenHash})`;
      return row ?? null;
    },

    async findTenantIdByStripeAccount(accountId) {
      const [row] = await prisma.$queryRaw<{ id: string | null }[]>`
        select app.find_tenant_id_by_stripe_account(${accountId}) as id`;
      return row?.id ?? null;
    },

    findDueAppointments(now, limit) {
      // As text with its time zone, because the driver would leave that out.
      return prisma.$queryRaw<AppointmentRef[]>`
        select appointment_id as "appointmentId", tenant_id as "tenantId"
        from app.find_due_appointments(${now.toISOString()}::timestamptz, ${limit}::int)`;
    },

    findDueNotifications(now, limit) {
      return prisma.$queryRaw<NotificationRef[]>`
        select notification_id as "notificationId", tenant_id as "tenantId"
        from app.find_due_notifications(${now.toISOString()}::timestamptz, ${limit}::int)`;
    },

    async saveStripeEvent({ id, source, type, accountId, objectId }, now) {
      const at = now.toISOString();
      const rows = await prisma.$queryRaw<unknown[]>`
        insert into app.stripe_events as known
          (id, source, type, account_id, object_id, next_attempt_at)
        values (${id}, ${source}::app.stripe_event_source, ${type}, ${accountId}, ${objectId},
          ${at}::timestamptz)
        on conflict (id) do update
          set status = 'pending', attempts = 0, next_attempt_at = excluded.next_attempt_at,
            error_code = null
          where known.status = 'failed'
        returning known.id`;
      return rows.length > 0;
    },

    async claimStripeEvent(id, now, until) {
      // One statement: a second worker waits for the first, then no longer finds it due.
      const [row] = await prisma.$queryRaw<ClaimedStripeEvent[]>`
        update app.stripe_events
        set status = 'processing', attempts = attempts + 1,
          next_attempt_at = ${until.toISOString()}::timestamptz
        where id = ${id} and status in ('pending', 'processing')
          and next_attempt_at <= ${now.toISOString()}::timestamptz
        returning id, source, type, account_id as "accountId", object_id as "objectId",
          attempts as attempt`;
      return row ?? null;
    },

    async finishStripeEvent({ id, attempt }, result) {
      const { count } = await prisma.stripeEvent.updateMany({
        where: { id, status: 'processing', attempts: attempt },
        data: { errorCode: null, ...result },
      });
      return count > 0;
    },

    async findDueStripeEvents(now, limit) {
      const rows = await prisma.stripeEvent.findMany({
        where: { status: { in: ['pending', 'processing'] }, nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: 'asc' },
        take: limit,
        select: { id: true },
      });
      return rows.map(({ id }) => id);
    },

    disconnect: () => prisma.$disconnect(),
  };
}

/** A unique key already has this value. Lets callers react without Prisma. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Something points to a row that does not exist, or that was to be deleted. */
export function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}

/**
 * The constraint appointments_no_overlap refused a row. Prisma has no code of its
 * own for it, so this looks at the one of PostgreSQL.
 */
export function isOverlapViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const { driverAdapterError } = (error.meta ?? {}) as {
    driverAdapterError?: { cause?: { originalCode?: string } };
  };
  return driverAdapterError?.cause?.originalCode === '23P01';
}

/**
 * There was no free connection for too long, or a transaction took too long. Nothing
 * was saved, so the same request can be sent again.
 */
export function isBusy(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code === 'P2028';
  // From the driver, which has no code for it.
  return error instanceof Error && error.message === 'timeout exceeded when trying to connect';
}
