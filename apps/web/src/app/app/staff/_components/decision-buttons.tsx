'use client';

import { useState, useTransition, type RefObject } from 'react';
import { CheckIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { approveTimeOff, declineTimeOff } from '../_lib/schedule-actions';
import { useOverlapCheck } from '@/components/schedule/use-overlap-check';

interface DecisionButtonsProps {
  businessId: string;
  timeOffId: string;
  /** Such as "Maren, 28 – 30 December", for screen readers. */
  what: string;
  /** Gets the focus, because the buttons disappear. */
  heading: RefObject<HTMLHeadingElement | null>;
}

/** For time off that someone asked for. */
export function DecisionButtons(props: DecisionButtonsProps) {
  const { businessId, timeOffId, what, heading } = props;
  const [error, setError] = useState<string>();
  const [running, setRunning] = useState<'approve' | 'decline'>();
  const [isPending, startTransition] = useTransition();
  const { dialog, check } = useOverlapCheck();
  const decide = (decision: 'approve' | 'decline') => {
    setRunning(decision);
    startTransition(async () => {
      const { error: problem, overlaps } = await (decision === 'approve'
        ? check((acceptedKey) => approveTimeOff(businessId, timeOffId, acceptedKey))
        : declineTimeOff(businessId, timeOffId));
      setError(problem);
      if (!problem && !overlaps) heading.current?.focus();
    });
  };
  const isBusy = (decision: string) => isPending && running === decision;
  return (
    <div className="flex w-full flex-col gap-gutter-sm">
      {error && <Notice tone="error" title={error} />}
      <div className="flex flex-wrap gap-gutter-sm">
        <Button
          variant="secondary"
          aria-label={`Approve ${what}`}
          pendingLabel={isBusy('approve') && 'Approving…'}
          disabled={isBusy('decline')}
          onClick={() => decide('approve')}
        >
          <CheckIcon aria-hidden />
          Approve
        </Button>
        <Button
          variant="neutral"
          aria-label={`Decline ${what}`}
          pendingLabel={isBusy('decline') && 'Declining…'}
          disabled={isBusy('approve')}
          onClick={() => decide('decline')}
        >
          Decline
        </Button>
      </div>
      {dialog}
    </div>
  );
}
