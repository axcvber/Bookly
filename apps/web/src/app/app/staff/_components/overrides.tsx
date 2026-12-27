'use client';

import { useRef, useState } from 'react';
import { PlusIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { removeOverride } from '../_lib/schedule-actions';
import type { OverrideItem } from '../_lib/types';
import { OverrideDialog } from './override-dialog';
import { ScheduleEntry } from './schedule-entry';
import { useOverlapCheck } from '@/components/schedule/use-overlap-check';

interface OverridesProps {
  businessId: string;
  staffId: string;
  today: string;
  items: OverrideItem[];
  canEdit: boolean;
}

/** Days on which someone works other hours than usual. */
export function Overrides({ canEdit, items, ...owner }: OverridesProps) {
  const { businessId, staffId } = owner;
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [isAdding, setIsAdding] = useState(false);
  const { dialog, check } = useOverlapCheck();
  return (
    <Panel
      title="Date overrides"
      titleRef={heading}
      actions={
        canEdit && (
          <Button ref={addButton} variant="secondary" onClick={() => setIsAdding(true)}>
            <PlusIcon aria-hidden />
            Add override
          </Button>
        )
      }
    >
      {items.length === 0 ? (
        <p className="text-body-md text-on-surface-variant">No days with other hours than usual.</p>
      ) : (
        <ul className="flex flex-col gap-gutter-sm">
          {items.map((item) => (
            <ScheduleEntry
              key={item.date}
              days={item.days}
              detail={item.times}
              badges={
                item.shifts.length > 0 ? (
                  <Badge>Other hours</Badge>
                ) : (
                  <Badge variant="neutral">Not working</Badge>
                )
              }
              heading={heading}
              {...(canEdit && {
                editDialog: (control) => (
                  <OverrideDialog {...control} {...owner} items={items} item={item} />
                ),
                removal: {
                  ...{ label: 'Remove', pendingLabel: 'Removing…' },
                  text: 'The weekly hours apply again on this day.',
                  nested: dialog,
                  run: async () => {
                    const { error } = await check((acceptedKey) =>
                      removeOverride(businessId, staffId, item.date, acceptedKey),
                    );
                    return error;
                  },
                },
              })}
            />
          ))}
        </ul>
      )}
      {canEdit && (
        <OverrideDialog
          {...owner}
          items={items}
          open={isAdding}
          onOpenChange={setIsAdding}
          returnFocusTo={addButton}
        />
      )}
    </Panel>
  );
}
