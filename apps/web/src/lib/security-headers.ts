import 'server-only';

interface Options {
  /** A new random value for every page. Only scripts that carry it may run. */
  nonce: string;
  /** Whether people open the app over HTTPS. */
  https: boolean;
  development: boolean;
  /** Where the images of businesses come from. */
  filesUrl: string;
  /** Where open calendars listen for changes. */
  realtimeUrl: string;
  /** Only the page where customers pay may use Stripe. */
  isPaymentPage: boolean;
}

/** Only the page itself, not what it asks for in the background. */
export const isPaymentPath = (path: string): boolean => /^\/b\/[^/]+\/pay\/[^/]+$/.test(path);

/** What the browser may load and do on our pages. */
export function contentSecurityPolicy({
  nonce,
  https,
  development,
  filesUrl,
  realtimeUrl,
  isPaymentPage,
}: Options): string {
  return [
    `default-src 'self'`,
    // React needs eval in development, for readable errors.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? ` 'unsafe-eval'` : ''}`,
    // The calendar places appointments with inline styles.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data: ${new URL(filesUrl).origin}`,
    `connect-src 'self' ${isPaymentPage ? 'https://api.stripe.com' : new URL(realtimeUrl).origin}`,
    // The card fields, and the pages of banks that ask for a confirmation. Stripe's script
    // itself is loaded by ours, which 'strict-dynamic' allows.
    ...(isPaymentPage
      ? ['frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com']
      : []),
    `font-src 'self'`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
