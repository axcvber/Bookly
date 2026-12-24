'use client';

import { ErrorState, type ErrorPageProps } from '@/components/error-state';
import './globals.css';

/** When even the root layout fails. It replaces that, so it is a whole document. */
export default function GlobalError({ error, retry }: ErrorPageProps) {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong – Bookly</title>
        <main className="mx-auto max-w-md px-page-margin py-section">
          <ErrorState error={error} retry={retry} />
        </main>
      </body>
    </html>
  );
}
