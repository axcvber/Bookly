import type { ReactNode } from 'react';
import { BusinessLogo } from '@/components/business/business-logo';

interface BusinessHeaderProps {
  name: string;
  address?: string | null;
  logo?: string | null;
  cover?: string | null;
  /** For example a button to book by chat */
  children?: ReactNode;
}

/** The top of a booking page. */
export function BusinessHeader({ name, address, logo, cover, children }: BusinessHeaderProps) {
  return (
    <div className="overflow-hidden rounded-panel bg-surface-container-lowest">
      {cover && (
        // Already small, and next/image would need the address when the app is built.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="h-32 w-full object-cover sm:h-44" />
      )}
      <div className="flex flex-wrap items-center gap-gutter-lg p-panel-pad">
        <BusinessLogo name={name} src={logo} size="lg" />
        <div className="min-w-40 flex-1">
          <p className="text-headline-lg wrap-anywhere">{name}</p>
          {address && (
            <p className="text-body-md wrap-anywhere text-on-surface-variant">{address}</p>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
