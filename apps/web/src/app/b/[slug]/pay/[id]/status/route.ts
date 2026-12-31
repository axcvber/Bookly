import { idSchema, paymentResponseSchema } from '@bookly/shared';
import { ApiError } from '@/lib/api/client';
import { publicApi } from '@/lib/api/public-api';

const answer = (body: object, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** Whether the payment has arrived, for the browser that waits. Only that. */
export async function GET(
  _request: Request,
  { params }: RouteContext<'/b/[slug]/pay/[id]/status'>,
) {
  const { slug, id } = await params;
  if (!idSchema.safeParse(id).success) return answer({ code: 'INVALID_INPUT' }, 400);
  try {
    const { state } = await publicApi(slug, `/payments/${id}`, { response: paymentResponseSchema });
    return answer({ state });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return answer({ code: error.code }, error.status ?? 503);
  }
}
