import { expect, it } from 'vitest';
import { contentSecurityPolicy, isPaymentPath } from './security-headers';

const id = '11111111-1111-4111-8111-111111111111';
const policyFor = (path: string) =>
  contentSecurityPolicy({
    ...{ nonce: 'x', https: true, development: false, isPaymentPage: isPaymentPath(path) },
    ...{ filesUrl: 'https://files.test/a', realtimeUrl: 'wss://live.test/a' },
  });

it('lets Stripe in only where customers pay', () => {
  const policy = policyFor(`/b/atelier-nord/pay/${id}`);
  expect(policy).toContain("connect-src 'self' https://api.stripe.com;");
  expect(policy).toContain('frame-src https://js.stripe.com');
  // Only what our own scripts load may run, also there.
  expect(policy).toContain("script-src 'self' 'nonce-x' 'strict-dynamic';");
  for (const path of [
    ...['/', '/b/atelier-nord', '/b/pay/x', '/app/calendar', '/login', `/manage/${id}`],
    ...[`/b/atelier-nord/pay/${id}/status`, `/x/b/atelier-nord/pay/${id}`],
  ]) {
    expect(policyFor(path)).not.toContain('stripe');
  }
});
