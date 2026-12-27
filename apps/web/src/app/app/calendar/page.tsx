import type { Metadata } from 'next';
import { CalendarDaysIcon } from 'lucide-react';
import { PageHeading } from '@/components/dashboard/page-heading';
import { EmptyState } from '@/components/ui/empty-state';
import { requireBusiness } from '@/lib/auth/session';
import { loadSetup } from '@/lib/business/load-setup';
import { SetupCard } from './_components/setup-card';

export const metadata: Metadata = { title: 'Calendar' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function CalendarPage() {
  const { business } = await requireBusiness();
  const setup = business.role === 'staff' ? null : await loadSetup(business.id);
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeading>Calendar</PageHeading>
      {setup && !setup.isPublished && <SetupCard setup={setup} />}
      <EmptyState icon={CalendarDaysIcon} title="No appointments yet">
        Bookings from your public page and the ones you add yourself will show here.
      </EmptyState>
    </div>
  );
}
