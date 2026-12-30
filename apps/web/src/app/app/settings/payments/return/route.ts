import { idSchema, paymentAccountResponseSchema } from '@bookly/shared';
import { NextResponse } from 'next/server';
import { ApiError } from '@/lib/api/client';
import { api, rememberBusiness } from '@/lib/auth/session';
import { getEnv } from '@/lib/server-env';

/**
 * Where Stripe leads people after its form, whether or not they have finished. So this
 * asks what Stripe says now, and the page shows it.
 */
export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const page = new URL('/app/settings/payments', getEnv().WEB_URL);
  if (searchParams.get('link') === 'expired') page.searchParams.set('link', 'expired');
  const id = idSchema.safeParse(searchParams.get('business'));
  if (id.success) {
    try {
      await api(`/businesses/${id.data}/payments/check`, {
        ...{ method: 'POST', response: paymentAccountResponseSchema },
      });
      // Another tab may have switched it. Only an owner of it gets this far.
      await rememberBusiness(id.data);
    } catch (error) {
      // The page then shows what we knew before, and a webhook brings the rest.
      if (!(error instanceof ApiError)) throw error;
    }
  }
  return NextResponse.redirect(page, 303);
}
