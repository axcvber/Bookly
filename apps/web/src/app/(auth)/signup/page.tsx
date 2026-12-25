import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignUpForm } from '@/app/(auth)/_components/forms';
import { readParams } from '@/app/(auth)/_lib/search-params';
import { isSignedIn } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'Create an account' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function SignUpPage({ searchParams }: PageProps<'/signup'>) {
  const { next } = await readParams(searchParams);
  if (await isSignedIn()) redirect(next);
  return <SignUpForm next={next} />;
}
