import type { Metadata } from 'next';
import { dateIn } from '@bookly/shared';
import { CalendarDaysIcon } from 'lucide-react';
import Link from 'next/link';
import { PageHeading } from '@/components/dashboard/page-heading';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { requireBusiness } from '@/lib/auth/session';
import { loadSetup } from '@/lib/business/load-setup';
import { Calendar } from './_components/calendar';
import { SetupCard } from './_components/setup-card';
import { loadCalendar, loadChoices } from './_lib/load-calendar';
import { readPlace } from './_lib/place';

export const metadata: Metadata = { title: 'Calendar' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function CalendarPage({ searchParams }: PageProps<'/app/calendar'>) {
  const { business } = await requireBusiness();
  const isStaff = business.role === 'staff';
  const place = readPlace(await searchParams, dateIn(business.timezone, new Date()));
  const [setup, calendar, choices] = await Promise.all([
    isStaff ? null : loadSetup(business.id),
    loadCalendar(business.id, place),
    loadChoices(business.id),
  ]);
  return (
    <div className="flex flex-col gap-gutter-lg">
      {calendar.staff.length === 0 && <PageHeading>Calendar</PageHeading>}
      {setup && !setup.isPublished && <SetupCard setup={setup} />}
      {calendar.staff.length > 0 ? (
        // After switching the business, nothing may stay open.
        <Calendar key={business.id} businessId={business.id} {...{ calendar, choices }} />
      ) : isStaff ? (
        <EmptyState icon={CalendarDaysIcon} title="No calendar yet">
          Ask an owner or admin to connect your login with your staff profile. Your appointments
          then show here.
        </EmptyState>
      ) : (
        <EmptyState
          icon={CalendarDaysIcon}
          title="Nobody to show yet"
          action={
            <Link href="/app/staff" className={buttonVariants({ variant: 'secondary' })}>
              Go to Staff
            </Link>
          }
        >
          The calendar has a column for each staff member. Add the first one to start.
        </EmptyState>
      )}
    </div>
  );
}
