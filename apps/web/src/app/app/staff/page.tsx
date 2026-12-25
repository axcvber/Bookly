import type { Metadata } from 'next';
import { IdCardIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/auth/session';
import { StaffList } from './_components/staff-list';
import { loadStaff } from './_lib/load-staff';

export const metadata: Metadata = { title: 'Staff' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function StaffPage() {
  const { business } = await requireBusiness();
  if (business.role === 'staff') {
    return (
      <EmptyPage section="Staff" icon={IdCardIcon} title="Nothing to do here yet">
        Your working hours and time off will show here.
      </EmptyPage>
    );
  }
  // After switching the business, nothing may stay open.
  return <StaffList key={business.id} {...await loadStaff(business.id)} />;
}
