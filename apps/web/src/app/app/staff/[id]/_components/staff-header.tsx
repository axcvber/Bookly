'use client';

import { useId, useOptimistic, useRef, useState, useTransition } from 'react';
import { ArrowLeftIcon, PencilIcon } from 'lucide-react';
import { staffClasses } from '@/components/calendar/staff-colors';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Switch } from '@/components/ui/switch';
import { TextLink } from '@/components/ui/text-link';
import { cn } from '@/lib/cn';
import { StaffDialog } from '../../_components/staff-dialog';
import type { StaffChoices, StaffMember } from '../../_lib/types';
import { setBookable } from '../../_lib/actions';

export function StaffHeader({ person, choices }: { person: StaffMember; choices: StaffChoices }) {
  const { name, title, photoUrl, color, services } = person;
  const [isEditing, setIsEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const servicesId = useId();
  return (
    <div className="flex flex-col items-start gap-gutter-md">
      <TextLink href="/app/staff" className="flex min-h-11 items-center gap-gutter-sm">
        <ArrowLeftIcon className="size-5" aria-hidden />
        All staff
      </TextLink>
      <div className="flex w-full flex-col gap-gutter-lg rounded-panel bg-surface-container-lowest p-panel-pad">
        <div className="flex flex-wrap items-center gap-gutter-lg">
          <Avatar name={name} src={photoUrl ?? undefined} size="xl" />
          <div className="min-w-40 flex-1">
            <h1 className="text-headline-lg wrap-anywhere">
              {name}
              <span
                className={cn(
                  'ml-gutter-sm inline-block size-3 rounded-full align-middle',
                  staffClasses[color].dot,
                )}
                aria-hidden
              />
            </h1>
            {title && <p className="text-body-md wrap-anywhere text-on-surface-variant">{title}</p>}
          </div>
          <div className="flex flex-wrap gap-gutter-sm">
            <Button ref={editButton} variant="neutral" onClick={() => setIsEditing(true)}>
              <PencilIcon aria-hidden />
              Edit
            </Button>
            <BookableSwitch person={person} businessId={choices.businessId} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <h2 id={servicesId} className="text-label-md text-on-surface-variant">
            Assigned services
          </h2>
          {services.length > 0 ? (
            <ul aria-labelledby={servicesId} className="contents">
              {services.map((service) => (
                <li key={service.id} className="max-w-full">
                  <Badge className="wrap-anywhere whitespace-normal">{service.name}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-label-md">None yet. Nobody can book {name} without one.</p>
          )}
        </div>
      </div>
      <StaffDialog
        {...{ person, choices }}
        open={isEditing}
        onOpenChange={setIsEditing}
        returnFocusTo={editButton}
      />
    </div>
  );
}

function BookableSwitch({ person, businessId }: { person: StaffMember; businessId: string }) {
  const id = useId();
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  // Moves at once, and back again if it could not be saved.
  const [isOn, setIsOn] = useOptimistic(person.bookable);
  const change = (next: boolean) =>
    startTransition(async () => {
      setIsOn(next);
      setError(await setBookable(businessId, person.id, next));
    });
  return (
    <>
      <div className="flex min-h-control-height items-center gap-gutter-md rounded-tile bg-surface-container-low px-gutter-lg">
        <label htmlFor={id} className="text-label-lg">
          Bookable online
        </label>
        <Switch id={id} checked={isOn} onCheckedChange={change} />
      </div>
      {error && <Notice tone="error" title={error} />}
    </>
  );
}
