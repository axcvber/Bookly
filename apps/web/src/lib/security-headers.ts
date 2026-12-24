import 'server-only';

interface Options {
  /** A new random value for every page. Only scripts that carry it may run. */
  nonce: string;
  /** Whether people open the app over HTTPS. */
  https: boolean;
  development: boolean;
}

/** What the browser may load and do on our pages. */
export function contentSecurityPolicy({ nonce, https, development }: Options): string {
  return [
    `default-src 'self'`,
    // React needs eval in development, for readable errors.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? ` 'unsafe-eval'` : ''}`,
    // The calendar places appointments with inline styles.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data:`,
    `font-src 'self'`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
