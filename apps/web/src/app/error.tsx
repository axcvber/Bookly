'use client';

import { ErrorState, type ErrorPageProps } from '@/components/error-state';

export default function RootError({ error, retry }: ErrorPageProps) {
  return (
    <main className="mx-auto max-w-md px-page-margin py-section">
      <ErrorState error={error} retry={retry} />
    </main>
  );
}
