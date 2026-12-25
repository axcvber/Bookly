import { SearchXIcon } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { START_PAGE } from '@/lib/auth/redirect';

export function NotFoundState() {
  return (
    <EmptyState
      icon={SearchXIcon}
      title="Page not found"
      action={
        <Link href={START_PAGE} className={buttonVariants({ variant: 'secondary' })}>
          Go to the start
        </Link>
      }
    >
      This page does not exist, or your role does not include it.
    </EmptyState>
  );
}
