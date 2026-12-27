import {
  priceText,
  serviceListResponseSchema,
  staffListResponseSchema,
  type ServiceResponse,
} from '@bookly/shared';
import type { Metadata } from 'next';
import { api, requireBusiness } from '@/lib/auth/session';
import { formatDuration, formatPrice } from '@/lib/format';
import { ServiceSetup } from '../_components/service-setup';
import { SetupPage } from '../_components/setup-page';

export const metadata: Metadata = { title: 'Add your services' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function ServicesStep() {
  const {
    business: { id },
  } = await requireBusiness('owner', 'admin');
  const [{ currency, services }, { staff }] = await Promise.all([
    api(`/businesses/${id}/services`, { response: serviceListResponseSchema }),
    api(`/businesses/${id}/staff`, { response: staffListResponseSchema }),
  ]);
  const active = services.filter((service) => service.active);
  const toItem = (service: ServiceResponse) => ({
    ...service,
    detail: `${formatDuration(service.durationMin)} · ${formatPrice(service.priceMinor, currency, 'en-GB')}`,
    typedPrice: priceText(service.priceMinor, currency),
  });
  return (
    <SetupPage
      step={2}
      title="What can customers book?"
      description="Start with your most important services. You can add the rest later."
      next={
        active.length > 0
          ? { href: '/onboarding/staff' }
          : { missing: 'Add at least one service first.' }
      }
    >
      <ServiceSetup
        key={id}
        businessId={id}
        currency={currency}
        services={active.map(toItem)}
        staffIds={staff.filter((person) => person.active).map((person) => person.id)}
      />
    </SetupPage>
  );
}
