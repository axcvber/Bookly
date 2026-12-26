import { availabilityQuerySchema, availabilityResponseSchema } from '@bookly/shared';
import { answerTimes, invalidTimesQuery } from '@/lib/api/answer-times';
import { publicApi } from '@/lib/api/public-api';

/** The free times of a week, for the browser. Everything else comes with the page. */
export async function GET(request: Request, { params }: RouteContext<'/b/[slug]/times'>) {
  const { slug } = await params;
  const { searchParams } = new URL(request.url);
  const query = availabilityQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return invalidTimesQuery();
  const { serviceId, staffId, from, to } = query.data;
  const search = new URLSearchParams({ serviceId, from, to, ...(staffId && { staffId }) });
  return answerTimes(() =>
    publicApi(slug, `/availability?${search.toString()}`, {
      response: availabilityResponseSchema,
    }),
  );
}
