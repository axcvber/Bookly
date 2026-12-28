'use client';

import { statuses } from '@/components/calendar/appointment-block';
import { statusVariants } from '@/components/calendar/appointment-details';
import { Badge } from '@/components/ui/badge';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { TextLink } from '@/components/ui/text-link';
import type { HistoryItem } from '../../_lib/types';

interface HistoryProps {
  title: string;
  items: HistoryItem[];
  empty: string;
  /** Below the list. */
  note?: string | undefined;
}

export function History({ title, items, empty, note }: HistoryProps) {
  return (
    <Panel title={title}>
      {items.length > 0 ? (
        <ul className="flex flex-col gap-gutter-sm">
          {items.map(({ id, status, when, what, href }) => {
            const { icon: Icon, label } = statuses[status];
            return (
              <ListRow key={id}>
                <div className="min-w-40 flex-1">
                  <p>
                    <TextLink href={href} className="text-body-strong text-on-surface tabular-nums">
                      {when}
                    </TextLink>
                  </p>
                  <p className="text-label-md wrap-anywhere text-on-surface-variant">{what}</p>
                </div>
                <Badge variant={statusVariants[status]}>
                  <Icon aria-hidden />
                  {label}
                </Badge>
              </ListRow>
            );
          })}
        </ul>
      ) : (
        <p className="text-body-md text-on-surface-variant">{empty}</p>
      )}
      {note && <p className="text-label-md text-on-surface-variant">{note}</p>}
    </Panel>
  );
}
