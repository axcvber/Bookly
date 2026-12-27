import { idSchema, livePassResponseSchema } from '@bookly/shared';
import { ApiError } from '@/lib/api/client';
import { api } from '@/lib/auth/session';
import { getEnv } from '@/lib/server-env';
import type { LivePass } from '../_lib/live-pass';

const answer = (body: LivePass | { code: string }, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** A pass to listen for changes, for the browser. The API checks who may have one. */
export async function GET(request: Request) {
  const id = idSchema.safeParse(new URL(request.url).searchParams.get('businessId'));
  if (!id.success) return answer({ code: 'INVALID_INPUT' }, 400);
  try {
    const pass = await api(`/businesses/${id.data}/calendar/live-pass`, {
      method: 'POST',
      response: livePassResponseSchema,
    });
    return answer({ ...pass, url: getEnv().REALTIME_URL });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return answer({ code: error.code }, error.status ?? 503);
  }
}
