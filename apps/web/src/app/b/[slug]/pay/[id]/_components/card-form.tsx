'use client';

import { useRef, useState, type RefObject } from 'react';
import { ChevronLeftIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { clockText } from '../_lib/clock-text';
import { useCardForm } from '../_lib/use-card-form';

interface CardFormProps {
  stripe: { clientSecret: string; accountId: string };
  publishableKey: string;
  /** For example "€20" */
  amount: string;
  secondsLeft: number;
  heading: RefObject<HTMLHeadingElement | null>;
  isPaying: boolean;
  onPaying: (isPaying: boolean) => void;
  onPaid: () => void;
  /** Gives the time back. Returns what went wrong, or nothing. */
  onRelease: () => Promise<string | undefined>;
}

export function CardForm(props: CardFormProps) {
  const { stripe, publishableKey, amount, secondsLeft, heading } = props;
  const { isPaying, onPaying, onPaid, onRelease } = props;
  const container = useRef<HTMLDivElement>(null);
  const { status, pay } = useCardForm(container, { ...stripe, publishableKey });
  const [error, setError] = useState<string>();
  const [isLeaving, setIsLeaving] = useState(false);

  const submit = async () => {
    setError(undefined);
    onPaying(true);
    const result = await pay();
    onPaying(false);
    if (result.isPaid) onPaid();
    else setError(result.error);
  };
  const leave = async () => {
    setIsLeaving(true);
    const problem = await onRelease();
    // Without a problem, another page is on its way.
    if (!problem) return;
    setError(problem);
    setIsLeaving(false);
  };

  return (
    <section
      aria-labelledby="pay"
      className="flex min-w-0 flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad max-lg:order-last"
    >
      <div className="flex flex-col gap-gutter-xs">
        <h2
          ref={heading}
          id="pay"
          tabIndex={-1}
          className="text-headline-md outline-none lg:text-headline-lg"
        >
          Pay to book your time
        </h2>
        <p className="text-body-md text-on-surface-variant">
          We hold it for you for{' '}
          <span role="timer" className="text-body-strong text-on-surface tabular-nums">
            {clockText(secondsLeft)}
          </span>{' '}
          minutes. It is booked once you have paid.
        </p>
        {/* Not every second: that would never stop talking. */}
        <p role="status" className="sr-only">
          {secondsLeft <= 60 && 'Less than one minute left to pay.'}
        </p>
      </div>
      {status === 'failed' ? (
        <Notice
          tone="error"
          title="The card fields could not load"
          action={
            <Button variant="neutral" onClick={() => window.location.reload()}>
              Try again
            </Button>
          }
        >
          They come from Stripe. Check your connection, or whether something blocks them.
        </Notice>
      ) : (
        // Until the fields are ready, they take no room: Stripe first makes them too high.
        <div className="@container relative">
          {status === 'loading' && <CardFieldsSkeleton />}
          <div
            ref={container}
            className={cn(status === 'loading' && 'absolute inset-x-0 top-0 opacity-0')}
          />
        </div>
      )}
      {error && <Notice tone="error" title={error} />}
      <div className="flex flex-wrap justify-between gap-gutter-md max-sm:flex-col-reverse">
        <Button
          variant="neutral"
          disabled={isPaying}
          pendingLabel={isLeaving && 'One moment…'}
          onClick={() => void leave()}
        >
          <ChevronLeftIcon aria-hidden />
          Choose another time
        </Button>
        <Button
          disabled={status !== 'ready' || isLeaving}
          pendingLabel={isPaying && 'Paying…'}
          onClick={() => void submit()}
        >
          Pay {amount}
        </Button>
      </div>
      <p className="text-label-md text-on-surface-variant">
        Stripe handles the payment. We never see your card details.
      </p>
    </section>
  );
}

/**
 * In the shape of Stripe's fields: card number, expiry date, security code and country. From
 * 600px on, Stripe puts the first three in one row.
 */
function CardFieldsSkeleton() {
  return (
    <div>
      <p role="status" className="sr-only">
        Loading the card fields…
      </p>
      <div className="grid grid-cols-2 gap-gutter-lg @min-[600px]:grid-cols-4">
        <FieldSkeleton className="col-span-2" />
        <FieldSkeleton />
        <FieldSkeleton />
        <FieldSkeleton className="col-span-full" />
      </div>
    </div>
  );
}

function FieldSkeleton({ className }: { className?: string }) {
  return (
    <div className={className}>
      <Skeleton className="mb-2 h-4 w-24 rounded-sm" />
      <Skeleton className="h-12.5" />
    </div>
  );
}
