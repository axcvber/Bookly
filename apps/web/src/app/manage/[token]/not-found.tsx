import { SearchXIcon } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';

export default function AppointmentNotFound() {
  return (
    <main className="mx-auto max-w-md px-page-margin py-section">
      <h1 className="sr-only">Your appointment</h1>
      <EmptyState icon={SearchXIcon} title="Appointment not found">
        This link does not lead to an appointment. Check that it is complete, or contact the
        business where you booked.
      </EmptyState>
    </main>
  );
}
