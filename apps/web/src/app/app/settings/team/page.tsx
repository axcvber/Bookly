import type { Metadata } from 'next';
import { invitationListResponseSchema, memberListResponseSchema } from '@bookly/shared';
import { api, requireBusiness } from '@/lib/auth/session';
import { formatDate } from '@/lib/format';
import { SettingsHeading } from '../_components/settings-heading';
import { Team } from './_components/team';
import { teamActions } from './_lib/team';

export const metadata: Metadata = { title: 'Team' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function TeamPage() {
  const { business } = await requireBusiness('owner', 'admin');
  const { id, role, timezone } = business;
  const [{ members }, { invitations }] = await Promise.all([
    api(`/businesses/${id}/members`, { response: memberListResponseSchema }),
    api(`/businesses/${id}/invitations`, { response: invitationListResponseSchema }),
  ]);
  const owners = members.filter((member) => member.role === 'owner').length;
  const day = (iso: string) => formatDate(iso, timezone, 'en-GB');
  return (
    <div className="flex flex-col gap-gutter-lg">
      <SettingsHeading current="Team" role={role} />
      <Team
        // No key: a second tab can switch the business while the dialog with a new link is open.
        businessId={id}
        members={members.map((member) => ({
          ...{ id: member.id, email: member.email, role: member.role, isYou: member.isYou },
          joined: day(member.joinedAt),
          actions: teamActions(role, member, owners),
        }))}
        invitations={invitations.map((invitation) => ({
          ...{ id: invitation.id, email: invitation.email, role: invitation.role },
          isExpired: invitation.isExpired,
          expires: day(invitation.expiresAt),
        }))}
      />
    </div>
  );
}
