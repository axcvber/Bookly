import type { ReactNode } from 'react';

export function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h1 className="rounded-panel bg-surface-container-lowest px-panel-pad py-gutter-lg text-headline-lg">
      {children}
    </h1>
  );
}
