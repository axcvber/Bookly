import 'server-only';

/**
 * The address that opened the connection to our proxy, for the limits of the API. Each
 * proxy adds the one it sees at the end. Everything before that comes from the visitor,
 * who can make it up. Never log it.
 */
export function visitorAddress(headers: Pick<Headers, 'get'>): string | undefined {
  return headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || undefined;
}
