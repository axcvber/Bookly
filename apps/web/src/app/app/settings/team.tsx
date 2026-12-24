'use client';

import { useRef, useState, useTransition } from 'react';
import type { MemberResponse, OpenInvitation } from '@bookly/shared';
import { ChevronDownIcon, UserMinusIcon, UserPlusIcon } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Notice } from '@/components/ui/notice';
import { roleNames } from '@/lib/dashboard-menu';
import { START_PAGE } from '@/lib/redirect';
import type { TeamActions } from '@/lib/team';
import { useFreshPage } from '@/lib/use-fresh-page';
import { cancelInvitation, changeRole, removeMember, renewInvitation } from './actions';
import { InviteDialog, LinkDialog, type NewLink } from './invite-dialog';

type Role = MemberResponse['role'];

export interface Member extends Omit<MemberResponse, 'joinedAt'> {
  joined: string;
  actions: TeamActions;
}

export interface Invitation extends Omit<OpenInvitation, 'expiresAt'> {
  expires: string;
}

interface TeamProps {
  businessId: string;
  members: Member[];
  invitations: Invitation[];
}

const rowClass =
  'flex flex-wrap items-center gap-gutter-md rounded-tile bg-surface-container-low p-gutter-md';

export function Team({ businessId, members, invitations }: TeamProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isInviting, setIsInviting] = useState(false);
  return (
    <section
      aria-labelledby="team"
      className="flex flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        {/* Gets the focus when the row with the button is gone. */}
        <h2 id="team" ref={heading} tabIndex={-1} className="text-headline-md outline-none">
          Team
        </h2>
        <Button onClick={() => setIsInviting(true)}>
          <UserPlusIcon aria-hidden />
          Invite someone
        </Button>
        <InviteDialog businessId={businessId} open={isInviting} onOpenChange={setIsInviting} />
      </div>
      <ul className="flex flex-col gap-gutter-sm">
        {members.map((member) => (
          <MemberRow key={member.id} {...{ businessId, member, heading }} />
        ))}
      </ul>
      {invitations.length > 0 && (
        <div className="flex flex-col gap-gutter-md">
          <h3 className="text-title-md">Open invitations</h3>
          <ul className="flex flex-col gap-gutter-sm">
            {invitations.map((invitation) => (
              <InvitationRow
                // A new link is a new invitation, but the dialog with it must stay.
                key={invitation.email}
                {...{ businessId, invitation, heading }}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

interface RowProps {
  businessId: string;
  heading: React.RefObject<HTMLHeadingElement | null>;
}

function MemberRow({ businessId, member, heading }: RowProps & { member: Member }) {
  const { id, email, role, isYou, joined, actions } = member;
  const [question, setQuestion] = useState<'remove' | 'owner'>();
  const [error, setError] = useState<string>();
  const [goTo, setGoTo] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  useFreshPage(goTo);

  const setRole = async (next: Role) => {
    const problem = await changeRole(businessId, id, next);
    // The menu and the pages you may open depend on your role.
    if (!problem && isYou) setGoTo(START_PAGE);
    return problem;
  };
  const choose = (next: Role) => {
    if (next === role) return;
    if (next === 'owner') return setQuestion('owner');
    startTransition(async () => setError(await setRole(next)));
  };

  return (
    <li className={rowClass}>
      <Avatar name={email} />
      <div className="min-w-40 flex-1">
        <p className="flex flex-wrap items-center gap-x-gutter-sm text-body-strong">
          <span className="min-w-0 wrap-anywhere">{email}</span>
          {isYou && <Badge variant="neutral">You</Badge>}
        </p>
        <p className="text-label-md text-on-surface-variant">Joined {joined}</p>
      </div>
      {actions.roles.length === 0 ? (
        <div className="w-full sm:w-auto sm:px-gutter-md sm:text-right">
          <p className="text-label-lg">{roleNames[role]}</p>
          {actions.reason && (
            <p className="text-label-md text-on-surface-variant">{actions.reason}</p>
          )}
        </div>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={trigger}
            render={<Button variant="surface" pendingLabel={isPending && 'Saving…'} />}
          >
            {roleNames[role]}
            <span className="sr-only">, change {email}</span>
            <ChevronDownIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Role</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={role} onValueChange={choose}>
                {actions.roles.map((item) => (
                  <DropdownMenuRadioItem key={item} value={item} closeOnClick>
                    {roleNames[item]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            {actions.canRemove && (
              <DropdownMenuItem variant="destructive" onClick={() => setQuestion('remove')}>
                <UserMinusIcon aria-hidden /> Remove from team
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {error && (
        <div className="w-full">
          <Notice tone="error" title={error} />
        </div>
      )}
      <ConfirmDialog
        open={question === 'remove'}
        onOpenChange={() => setQuestion(undefined)}
        title={`Remove ${email}?`}
        confirmLabel="Remove"
        pendingLabel="Removing…"
        onConfirm={() => removeMember(businessId, id)}
        returnFocusTo={heading}
      >
        They lose access at once. You can invite them again later.
      </ConfirmDialog>
      <ConfirmDialog
        open={question === 'owner'}
        onOpenChange={() => setQuestion(undefined)}
        title={`Make ${email} an owner?`}
        confirmLabel="Make owner"
        pendingLabel="Saving…"
        variant="default"
        onConfirm={() => setRole('owner')}
        returnFocusTo={trigger}
      >
        Owners can do everything, also change your role or remove you.
      </ConfirmDialog>
    </li>
  );
}

function InvitationRow({ businessId, invitation, heading }: RowProps & { invitation: Invitation }) {
  const { id, email, role, expires, isExpired } = invitation;
  const [isCancelling, setIsCancelling] = useState(false);
  const [link, setLink] = useState<NewLink>();
  const [isLinkOpen, setIsLinkOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const renew = () =>
    startTransition(async () => {
      const result = await renewInvitation(businessId, email, role);
      setError(result.error);
      setLink(result.invitation);
      setIsLinkOpen(result.invitation !== undefined);
    });

  return (
    <li className={rowClass}>
      <div className="min-w-40 flex-1">
        <p className="text-body-strong wrap-anywhere">{email}</p>
        <p className="text-label-md text-on-surface-variant">
          {roleNames[role]} · {isExpired ? 'Expired' : `Expires ${expires}`}
        </p>
      </div>
      <div className="flex flex-wrap gap-gutter-sm">
        <Button variant="surface" pendingLabel={isPending && 'Creating…'} onClick={renew}>
          New link<span className="sr-only"> for {email}</span>
        </Button>
        <Button variant="destructive" onClick={() => setIsCancelling(true)}>
          Cancel<span className="sr-only"> invitation of {email}</span>
        </Button>
      </div>
      {error && (
        <div className="w-full">
          <Notice tone="error" title={error} />
        </div>
      )}
      <LinkDialog link={link} open={isLinkOpen} onOpenChange={setIsLinkOpen} />
      <ConfirmDialog
        open={isCancelling}
        onOpenChange={setIsCancelling}
        title="Cancel this invitation?"
        confirmLabel="Cancel invitation"
        pendingLabel="Cancelling…"
        cancelLabel="Keep it"
        onConfirm={() => cancelInvitation(businessId, id)}
        returnFocusTo={heading}
      >
        The link sent to {email} stops working.
      </ConfirmDialog>
    </li>
  );
}
