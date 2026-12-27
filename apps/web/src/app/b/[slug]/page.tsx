import { cache } from 'react';
import { bookingPageResponseSchema } from '@bookly/shared';
import type { Metadata } from 'next';
import { io } from 'next/cache';
import { notFound } from 'next/navigation';
import { AccentStyle } from '@/components/accent-style';
import { ApiError } from '@/lib/api/client';
import { publicApi } from '@/lib/api/public-api';
import { Booking } from '@/components/booking-page/booking';

// The page arrives complete, without a placeholder.
export const instant = false;

const loadBusiness = cache(async (slug: string) => {
  // The page works with the current time, so nothing of it can be made in advance.
  await io();
  try {
    return await publicApi(slug, '', { response: bookingPageResponseSchema });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'BUSINESS_NOT_FOUND') notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: PageProps<'/b/[slug]'>): Promise<Metadata> {
  const { name } = await loadBusiness((await params).slug);
  return { title: name, description: `Book an appointment at ${name}.` };
}

export default async function BookingPage({ params }: PageProps<'/b/[slug]'>) {
  const business = await loadBusiness((await params).slug);
  return (
    <>
      {business.accentColor && <AccentStyle color={business.accentColor} />}
      <Booking business={business} />
    </>
  );
}
