import type { Metadata } from 'next';
import { ScissorsIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/session';

export const metadata: Metadata = { title: 'Services' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function ServicesPage() {
  await requireBusiness('owner', 'admin');
  return (
    <EmptyPage section="Services" icon={ScissorsIcon} title="No services yet">
      Your services will show here, with prices and durations.
    </EmptyPage>
  );
}
