import type { Metadata } from 'next';
import { ownStaffResponseSchema } from '@bookly/shared';
import { IdCardIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { api, requireBusiness } from '@/lib/auth/session';
import { sectionLabel } from '../_lib/dashboard-menu';
import { OwnSchedule } from './_components/own-schedule';
import { StaffList } from './_components/staff-list';
import { TimeOff } from './_components/time-off';
import { loadHolidays, loadRequests, loadSchedule } from './_lib/load-schedule';
import { loadStaff } from './_lib/load-staff';

export async function generateMetadata(): Promise<Metadata> {
  const { business } = await requireBusiness();
  return { title: sectionLabel('staff', business.role) };
}

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function StaffPage() {
  const { business } = await requireBusiness();
  if (business.role === 'staff') {
    const { staff } = await api(`/businesses/${business.id}/staff/me`, {
      response: ownStaffResponseSchema,
    });
    if (staff) {
      const schedule = await loadSchedule(business, staff.id);
      return (
        <OwnSchedule
          key={staff.id}
          {...{ businessId: business.id, staffId: staff.id, name: staff.name, schedule }}
        />
      );
    }
    return (
      <EmptyPage section="Schedule" icon={IdCardIcon} title="No schedule yet">
        Ask an owner or admin to connect your login with your staff profile. Your working hours and
        time off then show here.
      </EmptyPage>
    );
  }
  const [staff, requests, { today, holidays }] = await Promise.all([
    loadStaff(business.id),
    loadRequests(business),
    loadHolidays(business),
  ]);
  return (
    // After switching the business, nothing may stay open.
    <StaffList key={business.id} {...staff} requests={requests}>
      <TimeOff
        {...{ today, businessId: business.id, staffId: null, items: holidays }}
        kind="holidays"
      />
    </StaffList>
  );
}
