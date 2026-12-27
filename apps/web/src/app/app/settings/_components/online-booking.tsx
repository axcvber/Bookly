'use client';

import { useRef, useState, useTransition } from 'react';
import { EyeIcon } from 'lucide-react';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CopyField } from '@/components/ui/copy-field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { setPublished } from '@/lib/business/set-published';

interface OnlineBookingProps {
  businessId: string;
  isPublished: boolean;
  /** The page of the setup with something missing, before it can be switched on */
  missingStep: string | undefined;
  url: string;
}

export function OnlineBooking({ businessId, isPublished, missingStep, url }: OnlineBookingProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const switchOn = () =>
    startTransition(async () => {
      const problem = await setPublished(businessId, true);
      setError(problem);
      if (!problem) heading.current?.focus();
    });
  const preview = (
    <Link href="/preview" target="_blank" className={buttonVariants({ variant: 'neutral' })}>
      <EyeIcon aria-hidden />
      Preview
    </Link>
  );
  return (
    <Panel title="Online booking" titleRef={heading}>
      {isPublished ? (
        <>
          <p className="text-body-md text-on-surface-variant">Customers can book on your page.</p>
          <div className="max-w-md">
            <CopyField label="Your booking link" value={url} copyLabel="Copy link" />
          </div>
          <div className="flex flex-wrap gap-gutter-md">
            <Button variant="neutral" onClick={() => setIsAsking(true)}>
              Switch off
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-body-md text-on-surface-variant">
            Switched off. Your page shows only your contact details.
          </p>
          {error && <Notice tone="error" title={error} />}
          <div className="flex flex-wrap gap-gutter-md">
            {missingStep ? (
              <Link href={missingStep} className={buttonVariants()}>
                Continue setup
              </Link>
            ) : (
              <Button pendingLabel={isPending && 'Switching on…'} onClick={switchOn}>
                Switch on
              </Button>
            )}
            {preview}
          </div>
        </>
      )}
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        returnFocusTo={heading}
        title="Switch off online booking?"
        confirmLabel="Switch off"
        pendingLabel="Switching off…"
        variant="default"
        onConfirm={() => setPublished(businessId, false)}
      >
        Nobody can book new appointments until you switch it on again. Appointments that are already
        booked stay, and customers can still move or cancel them.
      </ConfirmDialog>
    </Panel>
  );
}
