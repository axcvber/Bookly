import { availabilityQuerySchema, availabilityResponseSchema } from '@bookly/shared';
import { ApiError } from '@/lib/api/client';
import { publicApi } from '@/lib/api/public-api';

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** The free times of a week, for the browser. Everything else comes with the page. */
export async function GET(request: Request, { params }: RouteContext<'/b/[slug]/times'>) {
  const { slug } = await params;
  const { searchParams } = new URL(request.url);
  const query = availabilityQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return answer({ code: 'INVALID_INPUT' }, 400);
  const { serviceId, staffId, from, to } = query.data;
  const search = new URLSearchParams({ serviceId, from, to, ...(staffId && { staffId }) });
  try {
    const path = `/availability?${search.toString()}` as const;
    return answer(await publicApi(slug, path, { response: availabilityResponseSchema }));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return answer({ code: error.code }, error.status ?? 503);
  }
}
