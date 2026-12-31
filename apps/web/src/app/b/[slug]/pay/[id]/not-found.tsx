import { SearchXIcon } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';

export default function PaymentNotFound() {
  return (
    <main className="mx-auto max-w-md px-page-margin py-section">
      <h1 className="sr-only">Payment</h1>
      <EmptyState icon={SearchXIcon} title="Payment not found">
        There is nothing to pay at this address. If you have booked, our email has a link to your
        appointment.
      </EmptyState>
    </main>
  );
}
