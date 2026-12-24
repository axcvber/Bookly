import type { Metadata } from 'next';
import { CenteredPage } from '@/components/auth/centered-page';

// Reset links contain a secret, so other sites must not see the address.
export const metadata: Metadata = { referrer: 'same-origin', robots: 'noindex' };

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return <CenteredPage>{children}</CenteredPage>;
}
