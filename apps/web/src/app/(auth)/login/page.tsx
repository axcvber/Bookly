import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/app/(auth)/_components/forms';
import { readParams } from '@/app/(auth)/_lib/search-params';
import { isSignedIn } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'Sign in' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next, error } = await readParams(searchParams);
  if (await isSignedIn()) redirect(next);
  return (
    <LoginForm
      next={next}
      problem={error ? 'Signing in did not finish. Please try again.' : undefined}
    />
  );
}
