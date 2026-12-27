'use client';

import { useEffect, useRef } from 'react';
import { CircleCheckIcon, ExternalLinkIcon } from 'lucide-react';
import Link from 'next/link';
import { CenteredPage } from '@/components/auth/centered-page';
import { buttonVariants } from '@/components/ui/button';
import { CopyField } from '@/components/ui/copy-field';
import { START_PAGE } from '@/lib/auth/redirect';

/** The end of the setup. */
export function Published({ url }: { url: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The form with the button is gone.
  useEffect(() => heading.current?.focus(), []);
  return (
    <CenteredPage>
      <div className="flex w-full max-w-md flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad sm:p-section">
        <CircleCheckIcon className="size-10 text-primary-strong" aria-hidden />
        <div className="flex flex-col gap-gutter-sm">
          <h1 ref={heading} tabIndex={-1} className="text-headline-lg outline-none">
            Your booking page is online
          </h1>
          <p className="text-body-md text-on-surface-variant">
            Customers can book now. Put the link on your website, in your profiles and in messages.
          </p>
        </div>
        <CopyField label="Your booking link" value={url} copyLabel="Copy link" />
        <div className="flex flex-col gap-gutter-md">
          <a href={url} target="_blank" className={buttonVariants({ variant: 'neutral' })}>
            <ExternalLinkIcon aria-hidden />
            Open booking page
          </a>
          <Link href={START_PAGE} className={buttonVariants({ variant: 'neutral' })}>
            Go to the calendar
          </Link>
        </div>
        <p className="text-label-md text-on-surface-variant">
          In the settings you can add your logo and colours, change the booking rules and invite
          your team.
        </p>
      </div>
    </CenteredPage>
  );
}
