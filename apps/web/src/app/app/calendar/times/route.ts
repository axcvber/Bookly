import { availabilityResponseSchema, idSchema, manualTimesQuerySchema } from '@bookly/shared';
import { answerTimes, invalidTimesQuery } from '@/lib/api/answer-times';
import { api } from '@/lib/auth/session';

/** Free times for the form, for the browser. The API checks who may see them. */
export async function GET(request: Request) {
  const { businessId, ...params } = Object.fromEntries(new URL(request.url).searchParams);
  // From the form and not the cookie, which a second tab may have changed.
  const id = idSchema.safeParse(businessId);
  const query = manualTimesQuerySchema.safeParse(params);
  if (!id.success || !query.success) return invalidTimesQuery();
  const search = new URLSearchParams(
    Object.entries(query.data).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return answerTimes(() =>
    api(`/businesses/${id.data}/appointments/times?${search.toString()}`, {
      response: availabilityResponseSchema,
    }),
  );
}
