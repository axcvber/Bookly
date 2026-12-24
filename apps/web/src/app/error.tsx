'use client';

import { ErrorState } from '@/components/error-state';

export default function RootError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto max-w-md px-page-margin py-section">
      <ErrorState retry={retry} />
    </main>
  );
}
