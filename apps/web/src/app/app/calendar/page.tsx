import type { Metadata } from 'next';
import { CalendarDaysIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'Calendar' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function CalendarPage() {
  await requireBusiness();
  return (
    <EmptyPage section="Calendar" icon={CalendarDaysIcon} title="No appointments yet">
      Bookings from your public page and the ones you add yourself will show here.
    </EmptyPage>
  );
}
