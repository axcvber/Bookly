import type { Metadata } from 'next';
import { ChartColumnIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'Analytics' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function AnalyticsPage() {
  await requireBusiness('owner', 'admin');
  return (
    <EmptyPage section="Analytics" icon={ChartColumnIcon} title="No numbers yet">
      Bookings, revenue and popular services will show here.
    </EmptyPage>
  );
}
