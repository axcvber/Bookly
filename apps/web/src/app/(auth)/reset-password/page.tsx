import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ResetPasswordForm } from '@/app/(auth)/_components/forms';
import { readParams } from '@/app/(auth)/_lib/search-params';

export const metadata: Metadata = { title: 'Choose a new password' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function ResetPasswordPage({ searchParams }: PageProps<'/reset-password'>) {
  const { tokenHash } = await readParams(searchParams);
  if (!tokenHash) redirect('/forgot-password');
  return <ResetPasswordForm tokenHash={tokenHash} />;
}
