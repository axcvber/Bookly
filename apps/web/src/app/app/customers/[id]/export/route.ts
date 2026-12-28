import { customerExportSchema, idSchema } from '@bookly/shared';
import { NextResponse } from 'next/server';
import { ApiError } from '@/lib/api/client';
import { api } from '@/lib/auth/session';
import { getEnv } from '@/lib/server-env';

/** A file with everything about one customer. The API checks who may have it. */
export async function GET(
  request: Request,
  { params }: RouteContext<'/app/customers/[id]/export'>,
): Promise<Response> {
  const id = idSchema.safeParse((await params).id);
  const businessId = idSchema.safeParse(new URL(request.url).searchParams.get('businessId'));
  if (!id.success || !businessId.success) return back('/app/customers');
  try {
    const data = await api(`/businesses/${businessId.data}/customers/${id.data}/export`, {
      response: customerExportSchema,
    });
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        // Without the name: files are sent around and end up in lists.
        'content-disposition': `attachment; filename="customer-${id.data.slice(0, 8)}.json"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    // The page says what is wrong, for example that this customer is gone.
    if (error instanceof ApiError && !error.isUnexpected) return back(`/app/customers/${id.data}`);
    throw error;
  }
}

const back = (path: string) => NextResponse.redirect(new URL(path, getEnv().WEB_URL), 303);
