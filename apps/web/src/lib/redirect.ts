/**
 * Turns the `next` parameter of a sign-in link into an address on our own site.
 * Anything else, such as //evil.com, falls back to the start page. Otherwise a
 * link to our real login could lead people to a fake site.
 */
export function safeRedirect(next: string | null, webUrl: string): URL {
  const home = new URL('/', webUrl);
  if (!next?.startsWith('/')) return home;
  const target = URL.parse(next, webUrl);
  return target?.origin === home.origin ? target : home;
}
