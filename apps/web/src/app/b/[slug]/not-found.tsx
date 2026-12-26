import { SearchXIcon } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';

export default function BookingNotFound() {
  return (
    <main className="mx-auto max-w-md px-page-margin py-section">
      <h1 className="sr-only">Booking</h1>
      <EmptyState icon={SearchXIcon} title="Booking page not found">
        There is no booking page at this address. Check the link, or ask the business for a new one.
      </EmptyState>
    </main>
  );
}
