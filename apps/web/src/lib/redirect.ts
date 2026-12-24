/** Where people go after signing in. Not /, because that only redirects again. */
export const START_PAGE = '/app/calendar';

/**
 * Turns the `next` parameter of a sign-in link into an address on our own site.
 * Anything else, such as //evil.com, falls back to START_PAGE. Otherwise a
 * link to our real login could lead people to a fake site.
 */
export function safeRedirect(next: string | null | undefined, webUrl: string): URL {
  const start = new URL(START_PAGE, webUrl);
  // Emails contain the whole address, the pages only a path.
  if (!next || !/^(\/|https?:\/\/)/.test(next)) return start;
  const target = URL.parse(next, webUrl);
  return target?.origin === start.origin && target.pathname !== '/' ? target : start;
}

export const pathOf = ({ pathname, search }: URL): string => pathname + search;

/** Adds where to go afterwards, unless they go there anyway. */
export function withNext(path: string, next: string): string {
  return next === START_PAGE ? path : `${path}?${new URLSearchParams({ next })}`;
}
