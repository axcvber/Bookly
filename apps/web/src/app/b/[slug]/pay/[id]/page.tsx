import { cache } from 'react';
import {
  bookingPageResponseSchema,
  idSchema,
  paymentResponseSchema,
  type BookingPageResponse,
  type PaymentResponse,
} from '@bookly/shared';
import type { Metadata } from 'next';
import { io } from 'next/cache';
import { notFound } from 'next/navigation';
import { AccentStyle } from '@/components/accent-style';
import { BusinessHeader } from '@/components/booking/business-header';
import { ApiError } from '@/lib/api/client';
import { publicApi } from '@/lib/api/public-api';
import { getEnv } from '@/lib/server-env';
import { Payment } from './_components/payment';

// The page arrives complete, without a placeholder.
export const instant = false;

type Loaded = { business: BookingPageResponse; payment: PaymentResponse };

const load = cache(async (slug: string, id: string): Promise<Loaded> => {
  // The page works with the current time, so nothing of it can be made in advance.
  await io();
  if (!idSchema.safeParse(id).success) notFound();
  try {
    const [business, payment] = await Promise.all([
      publicApi(slug, '', { response: bookingPageResponseSchema }),
      publicApi(slug, `/payments/${id}`, { response: paymentResponseSchema }),
    ]);
    return { business, payment };
  } catch (error) {
    const isUnknown =
      error instanceof ApiError &&
      (error.code === 'BUSINESS_NOT_FOUND' || error.code === 'PAYMENT_NOT_FOUND');
    if (isUnknown) notFound();
    throw error;
  }
});

export async function generateMetadata({
  params,
}: PageProps<'/b/[slug]/pay/[id]'>): Promise<Metadata> {
  const { slug, id } = await params;
  const { business } = await load(slug, id);
  return { title: `Pay ${business.name}`, robots: { index: false } };
}

/** The only page with scripts from Stripe, see proxy.ts. Open it with a full load. */
export default async function PaymentPage({ params }: PageProps<'/b/[slug]/pay/[id]'>) {
  const { slug, id } = await params;
  const { business, payment } = await load(slug, id);
  const { name, address, logoUrl, coverUrl, accentColor } = business;
  return (
    <>
      {accentColor && <AccentStyle color={accentColor} />}
      <main className="mx-auto flex max-w-booking flex-col gap-section px-page-margin pb-section sm:pt-section">
        <BusinessHeader {...{ name, address }} logo={logoUrl} cover={coverUrl} isPageTop />
        <Payment {...{ id, business, payment }} publishableKey={getEnv().STRIPE_PUBLISHABLE_KEY} />
      </main>
    </>
  );
}
