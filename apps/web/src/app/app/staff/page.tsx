import type { Metadata } from 'next';
import { IdCardIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/session';

export const metadata: Metadata = { title: 'Staff' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function StaffPage() {
  await requireBusiness();
  return (
    <EmptyPage section="Staff" icon={IdCardIcon} title="No staff yet">
      The people customers can book will show here, with their working hours.
    </EmptyPage>
  );
}
