import { Stripe } from 'stripe';

/** Never has Stripe's own text, which can quote what was sent. */
export class PaymentsError extends Error {
  override name = 'PaymentsError';

  constructor(
    /** A fixed name, to log. */
    readonly code: string,
    /**
     * `refused`: what was sent will never work. `no_access`: the account does not exist
     * or is no longer connected. `unavailable`: perhaps it works later.
     */
    readonly kind: 'refused' | 'no_access' | 'unavailable',
  ) {
    super('Stripe did not do what was asked');
  }
}

const name = (text: string) => text.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 60);

export function toPaymentsError(error: unknown): PaymentsError {
  if (!(error instanceof Stripe.errors.StripeError)) {
    return new PaymentsError(name(error instanceof Error ? error.name : 'UNKNOWN'), 'unavailable');
  }
  const code = name(error.code ?? error.type);
  if (error instanceof Stripe.errors.StripePermissionError) {
    return new PaymentsError(code, 'no_access');
  }
  // Not a wrong key (401) or too many requests (429): those are not about what was sent.
  return new PaymentsError(code, error.statusCode === 400 ? 'refused' : 'unavailable');
}
