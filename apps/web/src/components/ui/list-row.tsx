import type { ReactNode } from 'react';
import { Notice } from '@/components/ui/notice';

interface ListRowProps {
  children: ReactNode;
  /** What went wrong with this entry. Shown below it. */
  error?: string | undefined;
}

/** One entry of a list on a white panel, with its buttons. Goes into a `ul`. */
export function ListRow({ children, error }: ListRowProps) {
  return (
    <li className="flex flex-wrap items-center gap-gutter-md rounded-tile bg-surface-container-low p-gutter-md">
      {children}
      {error && (
        <div className="w-full">
          <Notice tone="error" title={error} />
        </div>
      )}
    </li>
  );
}
