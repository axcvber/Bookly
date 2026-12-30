'use client';

import { useState, useTransition } from 'react';
import type { PaymentAccountResponse } from '@bookly/shared';
import { ExternalLinkIcon } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { accountTexts } from '../_lib/account-texts';
import { startOnboarding } from '../_lib/payment-actions';

interface PaymentAccountProps {
  businessId: string;
  account: PaymentAccountResponse;
  /** The link to Stripe was already used, or too old. */
  isLinkExpired: boolean;
}

export function PaymentAccount({ businessId, account, isLinkExpired }: PaymentAccountProps) {
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const { badge, text, warning, action, hasDashboard } = accountTexts(account);
  const canConnect = account.status === 'none' || account.status === 'closed';
  const isCountryMissing = canConnect && !account.hasCountry;

  const openStripe = () =>
    startTransition(async () => {
      const result = await startOnboarding(businessId);
      setError(result.error);
      // Not a form: the Content Security Policy keeps those on our own pages.
      if (result.url) window.location.assign(result.url);
    });

  return (
    <Panel
      title="Online payments"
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
          <Button pendingLabel={isPending && 'Opening Stripe…'} onClick={openStripe}>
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
      </div>
    </Panel>
  );
}
