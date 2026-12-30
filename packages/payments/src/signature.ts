import { Stripe } from 'stripe';

const { signature } = Stripe.webhooks;
if (!signature) throw new Error('The Stripe library cannot check signatures');
const verifyHeader = signature.verifyHeader.bind(signature);

/** Also false for what was signed more than five minutes ago. Needs no API key. */
export function isSignedByStripe(body: Buffer, header: string, secret: string): boolean {
  try {
    return verifyHeader(body, header, secret);
  } catch {
    return false;
  }
}

/** Signs a webhook the way Stripe does. The timestamp is in seconds. */
export const signForTests = (payload: string, secret: string, timestamp?: number): string =>
  Stripe.webhooks.generateTestHeaderString({ payload, secret, ...(timestamp && { timestamp }) });
