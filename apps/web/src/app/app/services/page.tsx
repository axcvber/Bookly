import { priceText, serviceListResponseSchema, type ServiceResponse } from '@bookly/shared';
import type { Metadata } from 'next';
import { formatDuration, formatMoney } from '@/lib/format';
import { api, requireBusiness } from '@/lib/session';
import { ServiceList } from './_components/service-list';
import type { Service } from './_lib/types';

export const metadata: Metadata = { title: 'Services' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function ServicesPage() {
  const {
    business: { id },
  } = await requireBusiness('owner', 'admin');
  const { currency, categories, services } = await api(`/businesses/${id}/services`, {
    response: serviceListResponseSchema,
  });
  const items = services.map((service) => toItem(service, currency));
  const active = items.filter((service) => service.active);
  return (
    <ServiceList
      // After switching the business, nothing may stay open.
      key={id}
      businessId={id}
      currency={currency}
      categories={categories.map((category) => ({
        ...category,
        services: active.filter(({ categoryId }) => categoryId === category.id),
      }))}
      others={active.filter(({ categoryId }) => categoryId === null)}
      archived={items.filter((service) => !service.active)}
    />
  );
}

function toItem(service: ServiceResponse, currency: string): Service {
  const { durationMin, bufferBeforeMin, bufferAfterMin, priceMinor } = service;
  return {
    ...service,
    time: [
      formatDuration(durationMin),
      bufferBeforeMin > 0 && `${formatDuration(bufferBeforeMin)} before`,
      bufferAfterMin > 0 && `${formatDuration(bufferAfterMin)} after`,
    ]
      .filter(Boolean)
      .join(' · '),
    price: priceMinor === 0 ? 'Free' : formatMoney(priceMinor, currency, 'en-GB'),
    typedPrice: priceText(priceMinor, currency),
  };
}
