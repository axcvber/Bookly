import { availabilityQuerySchema, availabilityResponseSchema } from '@bookly/shared';
import { answerTimes, invalidTimesQuery } from '@/lib/api/answer-times';
import { api, requireBusiness } from '@/lib/auth/session';

/** The free times in the preview, for the browser. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = availabilityQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return invalidTimesQuery();
  const {
    business: { id },
  } = await requireBusiness('owner', 'admin');
  const { serviceId, staffId, from, to } = query.data;
  const search = new URLSearchParams({ serviceId, from, to, ...(staffId && { staffId }) });
  return answerTimes(() =>
    api(`/businesses/${id}/booking-page/availability?${search.toString()}`, {
      response: availabilityResponseSchema,
    }),
  );
}
