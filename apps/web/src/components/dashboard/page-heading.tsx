import type { ReactNode, Ref } from 'react';

interface PageHeadingProps {
  children: ReactNode;
  /** Buttons for the whole page. */
  actions?: ReactNode;
  /** To move the focus here when the part of the page that had it is gone. */
  ref?: Ref<HTMLHeadingElement>;
}

export function PageHeading({ children, actions, ref }: PageHeadingProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-gutter-md rounded-panel bg-surface-container-lowest px-panel-pad py-gutter-lg">
      <h1 ref={ref} tabIndex={ref ? -1 : undefined} className="text-headline-lg outline-none">
        {children}
      </h1>
      {actions && <div className="flex flex-wrap gap-gutter-sm max-sm:w-full">{actions}</div>}
    </div>
  );
}
