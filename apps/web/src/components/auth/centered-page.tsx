import type { ReactNode } from 'react';

export function CenteredPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center gap-section px-page-margin py-section sm:pt-16">
      <header className="text-headline-lg text-primary-strong">Bookly</header>
      <main className="flex w-full justify-center">{children}</main>
    </div>
  );
}
