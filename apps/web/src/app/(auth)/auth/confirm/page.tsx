import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConfirmEmailForm } from '@/app/(auth)/_components/forms';
import { readParams } from '@/app/(auth)/_lib/search-params';

export const metadata: Metadata = { title: 'Confirm your email' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function ConfirmPage({ searchParams }: PageProps<'/auth/confirm'>) {
  const { tokenHash, next } = await readParams(searchParams);
  if (!tokenHash) redirect('/login');
  return <ConfirmEmailForm tokenHash={tokenHash} next={next} />;
}
