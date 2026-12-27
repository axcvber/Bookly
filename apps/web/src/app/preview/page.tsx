import { bookingPageResponseSchema } from '@bookly/shared';
import type { Metadata } from 'next';
import { AccentStyle } from '@/components/accent-style';
import { Booking } from '@/components/booking-page/booking';
import { Notice } from '@/components/ui/notice';
import { api, requireBusiness } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'Preview' };

// The page arrives complete, without a placeholder.
export const instant = false;

/** The booking page as customers will see it, for owners and admins. */
export default async function PreviewPage() {
  const {
    business: { id },
  } = await requireBusiness('owner', 'admin');
  const business = await api(`/businesses/${id}/booking-page`, {
    response: bookingPageResponseSchema,
  });
  return (
    <>
      {business.accentColor && <AccentStyle color={business.accentColor} />}
      <div className="mx-auto max-w-booking p-page-margin">
        <Notice title="This is a preview">
          Customers see the same page, without this note. Try everything: nothing is booked.
        </Notice>
      </div>
      <Booking business={business} isPreview />
    </>
  );
}
