import type { Metadata } from 'next';
import { requireBusiness } from '@/lib/auth/session';
import { loadCustomer } from '../_lib/load-customers';
import { CustomerData } from './_components/customer-data';
import { CustomerHeader } from './_components/customer-header';
import { History } from './_components/history';
import { NotesForm } from './_components/notes-form';

// Not the name: titles end up in the history of the browser.
export const metadata: Metadata = { title: 'Customer' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function CustomerPage({ params }: PageProps<'/app/customers/[id]'>) {
  const { business } = await requireBusiness('owner', 'admin');
  const customer = await loadCustomer(business.id, (await params).id);
  const { id, notes, upcoming, past, hasMorePast } = customer;
  return (
    // Nothing typed for one customer may stay when another one opens.
    <div key={id} className="flex flex-col gap-gutter-lg">
      <CustomerHeader businessId={business.id} customer={customer} />
      <div className="grid items-start gap-gutter-lg xl:grid-cols-2">
        <NotesForm businessId={business.id} customerId={id} notes={notes} />
        <History title="Upcoming" items={upcoming} empty="Nothing is booked." />
      </div>
      <History
        title="Past and cancelled"
        items={past}
        empty="Nothing yet."
        note={hasMorePast ? `The last ${past.length}. The export has all of them.` : undefined}
      />
      <CustomerData businessId={business.id} customer={customer} />
    </div>
  );
}
