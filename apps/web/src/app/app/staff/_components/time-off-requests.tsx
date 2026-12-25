import type { RefObject } from 'react';
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import type { TimeOffRequest } from '../_lib/types';
import { DecisionButtons } from './decision-buttons';
import { ScheduleEntry } from './schedule-entry';

interface TimeOffRequestsProps {
  businessId: string;
  requests: TimeOffRequest[];
  /** Of the page: this panel is gone after the last decision. */
  heading: RefObject<HTMLHeadingElement | null>;
}

export function TimeOffRequests({ businessId, requests, heading }: TimeOffRequestsProps) {
  if (requests.length === 0) return null;
  return (
    <Panel title="Time off requests">
      <ul className="flex flex-col gap-gutter-sm">
        {requests.map(({ id, staffName, days, length, reason }) => (
          <ScheduleEntry
            key={id}
            days={`${staffName}, ${days}`}
            detail={reason}
            badges={<Badge variant="neutral">{length}</Badge>}
            heading={heading}
          >
            <DecisionButtons
              {...{ businessId, heading }}
              timeOffId={id}
              what={`${staffName}, ${days}`}
            />
          </ScheduleEntry>
        ))}
      </ul>
    </Panel>
  );
}
