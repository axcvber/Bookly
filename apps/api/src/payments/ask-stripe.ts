import { DomainError } from '@bookly/domain';
import { PaymentsError } from '@bookly/payments';
import type { Logger } from '@nestjs/common';

/** Calls Stripe. Its errors become ours, without their text. Never in a transaction. */
export async function askStripe<T>(
  logger: Logger,
  call: () => Promise<T>,
  /** What to say when Stripe will never do this. */
  refused: () => DomainError,
): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof PaymentsError)) throw error;
    logger.warn(`Stripe: ${error.code} (${error.kind})`);
    throw error.kind === 'refused' ? refused() : notAvailable();
  }
}

export const notAvailable = () =>
  new DomainError('STRIPE_NOT_AVAILABLE', 'Stripe does not answer right now. Try again later.');
