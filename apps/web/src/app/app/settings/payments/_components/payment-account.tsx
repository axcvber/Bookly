'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import type { PaymentAccountResponse } from '@bookly/shared';
import { ExternalLinkIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { accountTexts } from '../_lib/account-texts';
import { disconnectStripe, startOnboarding } from '../_lib/payment-actions';

interface PaymentAccountProps {
  businessId: string;
  account: PaymentAccountResponse;
  /** The link to Stripe was already used, or too old. */
  isLinkExpired: boolean;
}

export function PaymentAccount({ businessId, account, isLinkExpired }: PaymentAccountProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  // Stripe's page takes a few seconds to appear. Until then this one stays as it is.
  const [isLeaving, setIsLeaving] = useState(false);
  const isOpening = isPending || isLeaving;
  const router = useRouter();
  useEffect(() => {
    // With the back button, the browser can show this page exactly as it was left.
    const onShow = ({ persisted }: PageTransitionEvent) => {
      if (!persisted) return;
      setIsLeaving(false);
      router.refresh();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [router]);
  const { badge, text, warning, action, hasDashboard } = accountTexts(account);
  const canConnect = account.status === 'none' || account.status === 'closed';
  const isCountryMissing = canConnect && !account.hasCountry;

  const openStripe = () =>
    startTransition(async () => {
      const result = await startOnboarding(businessId);
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setError(undefined);
      setIsLeaving(true);
      // Not a form: the Content Security Policy keeps those on our own pages.
      window.location.assign(result.url);
    });

  return (
    <Panel
      title="Online payments"
      titleRef={heading}
      actions={badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
    >
      <p className="max-w-prose text-body-md text-on-surface-variant">{text}</p>
      {error ? (
        <Notice tone="error" title={error} />
      ) : (
        isLinkExpired &&
        action && <Notice title="The link to Stripe was too old. Open Stripe again to continue." />
      )}
      {warning && <Notice tone="error" title={warning} />}
      {isCountryMissing && (
        <Notice
          title="Choose your country first"
          action={
            <Link href="/app/settings" className={buttonVariants({ variant: 'neutral' })}>
              General settings
            </Link>
          }
        >
          Stripe needs the country of your business. It cannot change after connecting.
        </Notice>
      )}
      <div className="flex flex-wrap gap-gutter-md empty:hidden">
        {action && !isCountryMissing && (
          <Button pendingLabel={isOpening && 'Opening Stripe…'} onClick={openStripe}>
            {action}
          </Button>
        )}
        {account.status === 'in_review' && (
          // Asks Stripe, then leads back here. In case its message to us got lost.
          <a
            href={`/app/settings/payments/return?business=${businessId}`}
            className={buttonVariants()}
          >
            Check again
          </a>
        )}
        {hasDashboard && (
          <a
            href="https://dashboard.stripe.com"
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'neutral' })}
          >
            <ExternalLinkIcon aria-hidden />
            Stripe Dashboard
          </a>
        )}
        {!canConnect && !isOpening && (
          <Button variant="neutral" onClick={() => setIsAsking(true)}>
            Disconnect
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        returnFocusTo={heading}
        title="Disconnect your Stripe account?"
        confirmLabel="Disconnect"
        pendingLabel="Disconnecting…"
        onConfirm={() => disconnectStripe(businessId)}
      >
        Customers cannot pay you online until you connect a new account, and cannot book services
        that they have to pay online. Bookly cannot connect this account again. It stays at Stripe,
        with everything that was paid into it.
      </ConfirmDialog>
    </Panel>
  );
}
