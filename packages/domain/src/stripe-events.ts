import type { ClaimedStripeEvent, Database, StripeEventResult } from '@bookly/db';

// Events from Stripe. The API saves each one, and the worker claims it, does what it
// asks for and says how it went. A crash in between means that it is done again, so
// whatever handles an event must be safe to repeat.

const MINUTE = 60_000;
/** After this, someone who claimed an event has crashed. */
const CLAIM_MINUTES = 5;
/** How long to wait after each attempt that failed. */
const WAIT_MINUTES = [1, 5, 30, 120, 360];
const MAX_ATTEMPTS = WAIT_MINUTES.length + 1;

/** Null if someone else has it, or if there is nothing left to do. */
export async function claimStripeEvent(
  db: Database,
  id: string,
  now: Date,
): Promise<ClaimedStripeEvent | null> {
  const until = new Date(now.getTime() + CLAIM_MINUTES * MINUTE);
  const claimed = await db.claimStripeEvent(id, now, until);
  if (!claimed || claimed.attempt <= MAX_ATTEMPTS) return claimed;
  // Every attempt ended without a result, so this event stops the worker itself.
  await db.finishStripeEvent(claimed, { status: 'failed', errorCode: 'NEVER_FINISHED' });
  return null;
}

/** The code is a fixed name, never a text from outside. */
export type StripeEventOutcome =
  { outcome: 'processed' | 'ignored' } | { outcome: 'error'; code: string };

/** Says what became of it, or null if someone else took over in the meantime. */
export async function finishStripeEvent(
  db: Database,
  claimed: Pick<ClaimedStripeEvent, 'id' | 'attempt'>,
  result: StripeEventOutcome,
  now: Date,
): Promise<StripeEventResult['status'] | null> {
  const next = resultOf(claimed.attempt, result, now);
  return (await db.finishStripeEvent(claimed, next)) ? next.status : null;
}

function resultOf(attempt: number, result: StripeEventOutcome, now: Date): StripeEventResult {
  if (result.outcome !== 'error') return { status: result.outcome, processedAt: now };
  const errorCode = result.code.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 60) || 'UNKNOWN';
  const wait = WAIT_MINUTES[attempt - 1];
  if (wait === undefined) return { status: 'failed', errorCode };
  const nextAttemptAt = new Date(now.getTime() + wait * MINUTE);
  return { status: 'pending', nextAttemptAt, errorCode };
}
