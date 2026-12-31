import {
  priceText,
  serviceListResponseSchema,
  staffListResponseSchema,
  type PaymentMode,
  type ServiceResponse,
  type StaffResponse,
} from '@bookly/shared';
import type { Metadata } from 'next';
import { formatDuration, formatPrice } from '@/lib/format';
import { api, requireBusiness } from '@/lib/auth/session';
import { ServiceList } from './_components/service-list';
import type { Service } from './_lib/types';

export const metadata: Metadata = { title: 'Services' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function ServicesPage() {
  const {
    business: { id, role },
  } = await requireBusiness('owner', 'admin');
  const [{ currency, canTakePayments, categories, services }, { staff }] = await Promise.all([
    api(`/businesses/${id}/services`, { response: serviceListResponseSchema }),
    api(`/businesses/${id}/staff`, { response: staffListResponseSchema }),
  ]);
  const activeStaff = staff.filter((person) => person.active);
  const items = services.map((service) =>
    toItem(service, { currency, canTakePayments }, activeStaff),
  );
  const active = items.filter((service) => service.active);
  return (
    <ServiceList
      // After switching the business, nothing may stay open.
      key={id}
      businessId={id}
      currency={currency}
      paymentSetup={{ canTakePayments, isOwner: role === 'owner' }}
      categories={categories.map((category) => ({
        ...category,
        services: active.filter(({ categoryId }) => categoryId === category.id),
      }))}
      others={active.filter(({ categoryId }) => categoryId === null)}
      staff={activeStaff.map(({ id, name }) => ({ id, name }))}
      archived={items.filter((service) => !service.active)}
    />
  );
}

const paymentTexts: Record<PaymentMode, (deposit: string) => string> = {
  none: () => '',
  deposit: (deposit) => `Deposit ${deposit}`,
  full: () => 'Paid online',
};

function toItem(
  service: ServiceResponse,
  { currency, canTakePayments }: { currency: string; canTakePayments: boolean },
  staff: StaffResponse[],
): Service {
  const { durationMin, bufferBeforeMin, bufferAfterMin, priceMinor } = service;
  const { paymentMode, depositMinor } = service;
  const offering = staff.filter(({ serviceIds }) => serviceIds.includes(service.id));
  return {
    ...service,
    staffIds: offering.map(({ id }) => id),
    isUnoffered: staff.length > 0 && !offering.some(({ bookable }) => bookable),
    time: [
      formatDuration(durationMin),
      bufferBeforeMin > 0 && `${formatDuration(bufferBeforeMin)} before`,
      bufferAfterMin > 0 && `${formatDuration(bufferAfterMin)} after`,
    ]
      .filter(Boolean)
      .join(' · '),
    price: formatPrice(priceMinor, currency, 'en-GB'),
    typedPrice: priceText(priceMinor, currency),
    payment: paymentTexts[paymentMode](formatPrice(depositMinor ?? 0, currency, 'en-GB')),
    typedDeposit: depositMinor === null ? '' : priceText(depositMinor, currency),
    isUnpayable: paymentMode !== 'none' && !canTakePayments,
  };
}
