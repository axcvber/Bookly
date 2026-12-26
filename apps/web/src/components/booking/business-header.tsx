import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { BusinessLogo } from '@/components/business/business-logo';

interface BusinessHeaderProps {
  name: string;
  address?: string | null;
  logo?: string | null;
  cover?: string | null;
  /** At the top of a page of its own: touches the edges on phones, and is its heading. */
  isPageTop?: boolean;
  /** For example a button to book by chat */
  children?: ReactNode;
}

/** The top of a booking page. */
export function BusinessHeader(props: BusinessHeaderProps) {
  const { name, address, logo, cover, isPageTop, children } = props;
  const Name = isPageTop ? 'h1' : 'p';
  return (
    <div
      className={cn(
        'overflow-hidden rounded-panel bg-surface-container-lowest',
        isPageTop && 'max-sm:-mx-page-margin max-sm:rounded-none',
      )}
    >
      {cover && (
        // Already small, and next/image would need the address when the app is built.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="h-32 w-full object-cover sm:h-44" />
      )}
      <div className="flex flex-wrap items-center gap-gutter-lg p-panel-pad">
        <BusinessLogo name={name} src={logo} size="lg" />
        <div className="min-w-40 flex-1">
          <Name className="text-headline-lg wrap-anywhere">{name}</Name>
          {address && (
            <p className="text-body-md wrap-anywhere text-on-surface-variant">{address}</p>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
