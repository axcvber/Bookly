import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthCard } from '@/components/auth/auth-card';
import { CenteredPage } from '@/components/auth/centered-page';
import { buttonVariants } from '@/components/ui/button';
import { withNext } from '@/lib/auth/redirect';
import { isSignedIn, requireUser } from '@/lib/auth/session';
import { AcceptForm } from './_components/accept-form';

export const metadata: Metadata = {
  title: 'Invitation',
  // The address contains a secret.
  referrer: 'same-origin',
  robots: 'noindex',
};

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function InvitePage({ params }: PageProps<'/invite/[token]'>) {
  const { token } = await params;
  return (
    <CenteredPage>
      <Invitation token={token} />
    </CenteredPage>
  );
}

async function Invitation({ token }: { token: string }) {
  if (await isSignedIn()) {
    const { email } = await requireUser();
    return <AcceptForm token={token} email={email} />;
  }
  const next = `/invite/${token}`;
  return (
    <AuthCard
      title="Join your team on Bookly"
      description="Sign in or create an account with the email address that was invited."
    >
      <div className="flex flex-col gap-gutter-md">
        <Link href={withNext('/signup', next)} className={buttonVariants()}>
          Create an account
        </Link>
        <Link href={withNext('/login', next)} className={buttonVariants({ variant: 'neutral' })}>
          Sign in
        </Link>
      </div>
    </AuthCard>
  );
}
