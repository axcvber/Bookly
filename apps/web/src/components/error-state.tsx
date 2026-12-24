'use client';

import { CircleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export interface ErrorPageProps {
  error: unknown;
  retry: () => void;
}

export function ErrorState({ error, retry }: ErrorPageProps) {
  // Next.js gives errors from the server a number, which is also in our log.
  const reference = error instanceof Error && 'digest' in error ? String(error.digest) : undefined;
  return (
    <div role="alert">
      <EmptyState
        icon={CircleAlertIcon}
        title="Something went wrong"
        action={<Button onClick={retry}>Try again</Button>}
      >
        We could not load this page. Your data is safe.
        {reference && ` If you contact us, mention the number ${reference}.`}
      </EmptyState>
    </div>
  );
}
