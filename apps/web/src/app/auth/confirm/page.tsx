import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CenteredPage } from '@/components/auth/centered-page';
import { ConfirmEmailForm } from '@/components/auth/forms';
import { readParams } from '@/lib/search-params';

export const metadata: Metadata = {
  title: 'Confirm your email',
  referrer: 'same-origin',
  robots: 'noindex',
};

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function ConfirmPage({ searchParams }: PageProps<'/auth/confirm'>) {
  const { tokenHash, next } = await readParams(searchParams);
  if (!tokenHash) redirect('/login');
  return (
    <CenteredPage>
      <ConfirmEmailForm tokenHash={tokenHash} next={next} />
    </CenteredPage>
  );
}
