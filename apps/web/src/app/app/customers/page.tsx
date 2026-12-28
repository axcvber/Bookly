import type { Metadata } from 'next';
import { UsersRoundIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/auth/session';
import { CustomerList } from './_components/customer-list';
import { loadCustomers } from './_lib/load-customers';

export const metadata: Metadata = { title: 'Customers' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function CustomersPage() {
  const { business } = await requireBusiness('owner', 'admin');
  const first = await loadCustomers(business.id, { query: '', offset: 0 });
  if (first.customers.length === 0) {
    return (
      <EmptyPage section="Customers" icon={UsersRoundIcon} title="No customers yet">
        Everyone who books with you will show here, with their history and your notes.
      </EmptyPage>
    );
  }
  // After switching the business, nothing may stay open.
  return <CustomerList key={business.id} businessId={business.id} first={first} />;
}
