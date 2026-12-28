'use client';

import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { ArchiveIcon, IdCardIcon, PlusIcon } from 'lucide-react';
import { staffClasses } from '@/components/calendar/staff-colors';
import { ActionsMenu } from '@/components/dashboard/actions-menu';
import { ArchivedList } from '@/components/dashboard/archived-list';
import { PageHeading } from '@/components/dashboard/page-heading';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { TextLink } from '@/components/ui/text-link';
import { cn } from '@/lib/cn';
import { useMove } from '@/hooks/use-move';
import { archiveStaff, deleteStaff, moveStaff, restoreStaff } from '../_lib/actions';
import type { ArchivedMember, StaffChoices, StaffMember, TimeOffRequest } from '../_lib/types';
import { StaffDialog } from './staff-dialog';
import { TimeOffRequests } from './time-off-requests';

interface StaffListProps {
  active: StaffMember[];
  archived: ArchivedMember[];
  choices: StaffChoices;
  /** What still needs a decision */
  requests: TimeOffRequest[];
  /** Between the staff and the archived people */
  children: ReactNode;
}

export function StaffList(props: StaffListProps) {
  const { active, archived, choices, requests, children } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeading
        ref={heading}
        actions={
          <Button ref={addButton} onClick={() => setIsAdding(true)}>
            <PlusIcon aria-hidden />
            Add staff member
          </Button>
        }
      >
        Staff
      </PageHeading>
      <p role="status" className="sr-only">
        {message}
      </p>
      <TimeOffRequests {...{ requests, heading }} businessId={choices.businessId} />
      {active.length === 0 ? (
        <EmptyState icon={IdCardIcon} title="No staff yet">
          Add the people customers can book. If you work alone, add yourself.
        </EmptyState>
      ) : (
        <Panel title="All staff" showTitle={false}>
          <ul className="flex flex-col gap-gutter-sm">
            {active.map((person, index) => (
              <StaffRow
                key={person.id}
                {...{ person, index, choices, heading }}
                count={active.length}
                announce={setMessage}
              />
            ))}
          </ul>
        </Panel>
      )}
      {children}
      <ArchivedList
        title="Archived staff"
        items={archived.map(({ title, ...item }) => ({ ...item, detail: title }))}
        onRestore={(id) => restoreStaff(choices.businessId, id)}
        onDelete={(id) => deleteStaff(choices.businessId, id)}
        heading={heading}
        announce={setMessage}
      />
      <StaffDialog
        choices={choices}
        open={isAdding}
        onOpenChange={setIsAdding}
        returnFocusTo={addButton}
      />
    </div>
  );
}

interface StaffRowProps {
  person: StaffMember;
  index: number;
  count: number;
  choices: StaffChoices;
  heading: RefObject<HTMLHeadingElement | null>;
  announce: (message: string) => void;
}

function StaffRow({ person, index, count, choices, heading, announce }: StaffRowProps) {
  const { id, name, title, photoUrl, color, services, bookable, hasHours } = person;
  const { businessId } = choices;
  const [open, setOpen] = useState<'edit' | 'archive'>();
  const { trigger, error, start } = useMove({
    ...{ name, index, count, announce },
    move: (direction) => moveStaff(businessId, id, direction),
  });
  const offered =
    services.length === 0
      ? 'No services'
      : `${services.length} ${services.length === 1 ? 'service' : 'services'}`;
  return (
    <ListRow error={error}>
      <Avatar name={name} src={photoUrl ?? undefined} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere">
          <TextLink href={`/app/staff/${id}`} className="text-body-strong text-on-surface">
            {name}
          </TextLink>
          <span
            className={cn(
              'ml-gutter-sm inline-block size-2.5 rounded-full',
              staffClasses[color].dot,
            )}
            aria-hidden
          />
        </p>
        <p className="text-label-md wrap-anywhere text-on-surface-variant">
          {title ? `${title} · ${offered}` : offered}
        </p>
        {(!bookable || !hasHours) && (
          <div className="mt-gutter-xs flex flex-wrap gap-gutter-xs">
            {!bookable && <Badge variant="neutral">Not bookable online</Badge>}
            {!hasHours && <Badge variant="neutral">No working hours</Badge>}
          </div>
        )}
      </div>
      <ActionsMenu
        {...{ id, name, trigger, index, count }}
        editLabel="Edit"
        onEdit={() => setOpen('edit')}
        onMove={start}
      >
        <DropdownMenuItem onClick={() => setOpen('archive')}>
          <ArchiveIcon aria-hidden /> Archive
        </DropdownMenuItem>
      </ActionsMenu>
      <StaffDialog
        {...{ person, choices }}
        open={open === 'edit'}
        onOpenChange={() => setOpen(undefined)}
        returnFocusTo={trigger}
      />
      <ConfirmDialog
        open={open === 'archive'}
        onOpenChange={() => setOpen(undefined)}
        title={`Archive ${name}?`}
        confirmLabel="Archive"
        pendingLabel="Archiving…"
        variant="default"
        onConfirm={() => archiveStaff(businessId, id)}
        returnFocusTo={heading}
      >
        Customers can no longer book them. A connected login is disconnected, but can still sign in:
        remove it in Settings, under Team, if you want that to end.
      </ConfirmDialog>
    </ListRow>
  );
}
