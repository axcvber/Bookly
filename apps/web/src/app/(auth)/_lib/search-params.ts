import 'server-only';
import { pathOf, safeRedirect } from '@/lib/auth/redirect';
import { getEnv } from '@/lib/server-env';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const single = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

export async function readParams(searchParams: SearchParams) {
  const params = await searchParams;
  const { WEB_URL } = getEnv();
  return {
    next: pathOf(safeRedirect(single(params['next']), WEB_URL)),
    tokenHash: single(params['token_hash']),
    error: single(params['error']),
  };
}
