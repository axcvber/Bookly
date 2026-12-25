'use client';

import { useRef, useState } from 'react';
import { PlusIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { removeTimeOff } from '../_lib/schedule-actions';
import type { TimeOffItem } from '../_lib/types';
import { DecisionButtons } from './decision-buttons';
import { ScheduleEntry } from './schedule-entry';
import { TimeOffDialog } from './time-off-dialog';

/** Whose it is, and what the reader may do with it. */
type Kind = 'managed' | 'own' | 'holidays' | 'holidays-to-read';

const texts = {
  managed: {
    ...{ title: 'Time off', add: 'Add time off', edit: 'Edit time off' },
    ...{ empty: 'No time off planned.', description: undefined },
    ...{ reason: 'Reason', hint: 'Optional. Customers never see it.' },
  },
  own: {
    ...{ title: 'Time off', add: 'Request time off', edit: '' },
    ...{ empty: 'No time off planned.', reason: 'Reason' },
    description: 'An owner or admin approves or declines it.',
    hint: 'Optional. Owners and admins see it, customers never do.',
  },
  holidays: {
    ...{ title: 'Business holidays', add: 'Add holiday', edit: 'Edit holiday' },
    ...{ empty: 'No holidays planned.', description: 'Nobody can be booked at this time.' },
    ...{ reason: 'Name', hint: 'Optional, such as Christmas. Customers never see it.' },
  },
};

interface TimeOffProps {
  kind: Kind;
  businessId: string;
  /** Null for holidays of the whole business. */
  staffId: string | null;
  today: string;
  items: TimeOffItem[];
}

export function TimeOff({ kind, businessId, staffId, today, items }: TimeOffProps) {
  const text = texts[kind === 'holidays-to-read' ? 'holidays' : kind];
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [isAdding, setIsAdding] = useState(false);
  const canManage = kind === 'managed' || kind === 'holidays';
  const form = {
    ...{ businessId, staffId, today, description: text.description },
    ...{ reasonLabel: text.reason, reasonHint: text.hint },
  };

  const removalOf = ({ id, status }: TimeOffItem) => {
    if (!canManage && !(kind === 'own' && status !== 'approved')) return undefined;
    const run = () => removeTimeOff(businessId, staffId, id);
    return kind === 'own' && status === 'pending'
      ? {
          ...{ label: 'Withdraw', pendingLabel: 'Withdrawing…', run },
          text: 'Owners and admins no longer see this request.',
        }
      : {
          ...{ label: 'Remove', pendingLabel: 'Removing…', run },
          text:
            status === 'approved'
              ? 'The usual working hours apply again.'
              : 'It is also removed for everyone else.',
        };
  };

  return (
    <Panel
      title={text.title}
      titleRef={heading}
      actions={
        kind !== 'holidays-to-read' && (
          <Button ref={addButton} variant="secondary" onClick={() => setIsAdding(true)}>
            <PlusIcon aria-hidden />
            {text.add}
          </Button>
        )
      }
    >
      {items.length === 0 ? (
        <p className="text-body-md text-on-surface-variant">{text.empty}</p>
      ) : (
        <ul className="flex flex-col gap-gutter-sm">
          {items.map((item) => (
            <ScheduleEntry
              key={item.id}
              days={item.days}
              detail={item.reason}
              badges={
                <>
                  <Badge variant="neutral">{item.length}</Badge>
                  <StatusBadge status={item.status} isOwn={kind === 'own'} />
                </>
              }
              heading={heading}
              editDialog={
                canManage && item.status === 'approved'
                  ? (control) => (
                      <TimeOffDialog
                        {...{ ...control, ...form, item }}
                        title={text.edit}
                        submitLabel="Save"
                      />
                    )
                  : undefined
              }
              removal={removalOf(item)}
            >
              {kind === 'managed' && item.status === 'pending' && (
                <DecisionButtons
                  {...{ businessId, heading }}
                  timeOffId={item.id}
                  what={item.days}
                />
              )}
            </ScheduleEntry>
          ))}
        </ul>
      )}
      <TimeOffDialog
        {...form}
        title={text.add}
        submitLabel={kind === 'own' ? 'Send request' : text.add}
        open={isAdding}
        onOpenChange={setIsAdding}
        returnFocusTo={addButton}
      />
    </Panel>
  );
}

/** Managers only need to know what is not approved. */
function StatusBadge({ status, isOwn }: { status: TimeOffItem['status']; isOwn: boolean }) {
  if (status === 'declined') return <Badge variant="destructive">Declined</Badge>;
  if (status === 'pending') return <Badge variant="solid">Waiting</Badge>;
  return isOwn && <Badge>Approved</Badge>;
}
