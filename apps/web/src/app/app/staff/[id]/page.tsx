import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireBusiness } from '@/lib/auth/session';
import { Overrides } from '../_components/overrides';
import { TimeOff } from '../_components/time-off';
import { loadSchedule } from '../_lib/load-schedule';
import { loadStaff } from '../_lib/load-staff';
import { StaffHeader } from './_components/staff-header';
import { WeeklyHours } from './_components/weekly-hours';

export const metadata: Metadata = { title: 'Staff member' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function StaffMemberPage({ params }: PageProps<'/app/staff/[id]'>) {
  const { business } = await requireBusiness('owner', 'admin');
  const { id } = await params;
  const { active, choices } = await loadStaff(business.id);
  // Also for archived people, and after switching to another business.
  const person = active.find((item) => item.id === id);
  if (!person) notFound();
  const { today, hours, overrides, timeOff, holidays } = await loadSchedule(business, id);
  const owner = { businessId: business.id, staffId: id, today };
  return (
    <div className="flex flex-col gap-gutter-lg">
      <StaffHeader person={person} choices={choices} />
      {/* Nothing typed for one person may stay when another one opens. */}
      <WeeklyHours key={id} businessId={business.id} staffId={id} hours={hours}>
        <div className="grid items-start gap-gutter-lg xl:grid-cols-2">
          <Overrides {...owner} items={overrides} canEdit />
          <TimeOff {...owner} items={timeOff} kind="managed" />
        </div>
        <TimeOff {...owner} staffId={null} items={holidays} kind="holidays-to-read" />
      </WeeklyHours>
    </div>
  );
}
