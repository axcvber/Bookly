import {
  memberListResponseSchema,
  scheduleResponseSchema,
  serviceListResponseSchema,
  staffListResponseSchema,
} from '@bookly/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { api, requireBusiness } from '@/lib/auth/session';
import { loadSetup } from '@/lib/business/load-setup';
import { LAST_STEP } from '@/lib/business/setup';
import { SetupPage } from '../_components/setup-page';
import { StaffSetup } from '../_components/staff-setup';

export const metadata: Metadata = { title: 'Add your team' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function StaffStep() {
  const {
    business: { id },
  } = await requireBusiness('owner', 'admin');
  const setup = await loadSetup(id);
  if (!setup.hasServices) redirect('/onboarding/services');
  const [{ staff }, { services }, { members }] = await Promise.all([
    api(`/businesses/${id}/staff`, { response: staffListResponseSchema }),
    api(`/businesses/${id}/services`, { response: serviceListResponseSchema }),
    api(`/businesses/${id}/members`, { response: memberListResponseSchema }),
  ]);
  const people = await Promise.all(
    staff
      .filter((person) => person.active)
      .map(async (person) => {
        const path = `/businesses/${id}/staff/${person.id}/schedule` as const;
        const { hours } = await api(path, { response: scheduleResponseSchema });
        return { ...person, hours };
      }),
  );
  const own = members.find(({ isYou }) => isYou)?.id ?? null;
  return (
    <SetupPage
      step={3}
      title="Who can customers book?"
      description="Start with yourself if customers can book you. Everyone offers all services at first."
      back="/onboarding/services"
      next={
        setup.hasStaff
          ? { href: LAST_STEP }
          : { missing: 'Add someone with working hours who offers a service.' }
      }
    >
      <StaffSetup
        key={id}
        businessId={id}
        people={people}
        serviceIds={services.filter(({ active }) => active).map((service) => service.id)}
        // Null when it already belongs to someone.
        ownLogin={people.some(({ membershipId }) => membershipId === own) ? null : own}
      />
    </SetupPage>
  );
}
