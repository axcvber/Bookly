'use client';

import { CircleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export function ErrorState({ retry }: { retry: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        icon={CircleAlertIcon}
        title="Something went wrong"
        action={<Button onClick={retry}>Try again</Button>}
      >
        We could not load this page. Your data is safe.
      </EmptyState>
    </div>
  );
}
