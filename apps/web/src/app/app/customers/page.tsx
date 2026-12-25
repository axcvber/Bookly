import type { Metadata } from 'next';
import { UsersRoundIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'Customers' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function CustomersPage() {
  await requireBusiness('owner', 'admin');
  return (
    <EmptyPage section="Customers" icon={UsersRoundIcon} title="No customers yet">
      Everyone who books with you will show here, with their history and your notes.
    </EmptyPage>
  );
}
