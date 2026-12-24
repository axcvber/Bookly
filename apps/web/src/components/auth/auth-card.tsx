import type { ReactNode } from 'react';

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** Below the card, for example "New here? Create an account" */
  footer?: ReactNode;
}

/** One task in the middle of the page: signing in, an invitation, a new business. */
export function AuthCard({ title, description, children, footer }: AuthCardProps) {
  return (
    <div className="flex w-full max-w-md flex-col gap-gutter-lg">
      <div className="flex flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad sm:p-section">
        <div className="flex flex-col gap-gutter-sm">
          <h1 className="text-headline-lg wrap-anywhere">{title}</h1>
          {description && (
            <p className="text-body-md wrap-anywhere text-on-surface-variant">{description}</p>
          )}
        </div>
        {children}
      </div>
      {footer && <p className="text-center text-body-md text-on-surface-variant">{footer}</p>}
    </div>
  );
}
