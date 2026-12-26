import 'server-only';
import type { AvailabilityResponse } from '@bookly/shared';
import { ApiError } from '@/lib/api/client';

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export const invalidTimesQuery = () => answer({ code: 'INVALID_INPUT' }, 400);

/** Answers the browser with free times. Only the code of an error, never its text. */
export async function answerTimes(load: () => Promise<AvailabilityResponse>): Promise<Response> {
  try {
    return answer(await load());
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return answer({ code: error.code }, error.status ?? 503);
  }
}
