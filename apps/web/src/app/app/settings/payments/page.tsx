import type { Metadata } from 'next';
import { paymentAccountResponseSchema } from '@bookly/shared';
import { api, requireBusiness } from '@/lib/auth/session';
import { SettingsHeading } from '../_components/settings-heading';
import { PaymentAccount } from './_components/payment-account';

export const metadata: Metadata = { title: 'Payments' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function PaymentsPage({ searchParams }: PageProps<'/app/settings/payments'>) {
  const { business } = await requireBusiness('owner');
  const { id, role } = business;
  const [{ link }, account] = await Promise.all([
    searchParams,
    api(`/businesses/${id}/payments`, { response: paymentAccountResponseSchema }),
  ]);
  return (
    <div className="flex flex-col gap-gutter-lg">
      <SettingsHeading current="Payments" role={role} />
      <PaymentAccount
        key={id}
        businessId={id}
        account={account}
        isLinkExpired={link === 'expired'}
      />
    </div>
  );
}
