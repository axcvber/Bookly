import { availabilityResponseSchema, moveAvailabilityQuerySchema } from '@bookly/shared';
import { answerTimes, invalidTimesQuery } from '@/lib/api/answer-times';
import { manageApi } from '@/lib/api/public-api';

/** The free times that an appointment can move to, for the browser. */
export async function GET(request: Request, { params }: RouteContext<'/manage/[token]/times'>) {
  const { token } = await params;
  const { searchParams } = new URL(request.url);
  const query = moveAvailabilityQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return invalidTimesQuery();
  const search = new URLSearchParams(query.data);
  return answerTimes(() =>
    manageApi(token, `/availability?${search.toString()}`, {
      response: availabilityResponseSchema,
    }),
  );
}
