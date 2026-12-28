import {
  dateIn,
  invitationListResponseSchema,
  memberListResponseSchema,
  policiesSchema,
  profileResponseSchema,
  remindersSchema,
  serviceListResponseSchema,
  type BusinessResponse,
  type NotificationType,
} from '@bookly/shared';
import type { Metadata } from 'next';
import { PageHeading } from '@/components/dashboard/page-heading';
import { currencies, timezones } from '@/components/business/region-options';
import { loadFailedEmails } from '@/lib/business/load-failed-emails';
import { loadSetup } from '@/lib/business/load-setup';
import { LAST_STEP, nextStep } from '@/lib/business/setup';
import { formatDate, formatDay, formatTime } from '@/lib/format';
import { getEnv } from '@/lib/server-env';
import { api, requireBusiness } from '@/lib/auth/session';
import { teamActions } from './_lib/team';
import { FailedEmails } from './_components/failed-emails';
import { OnlineBooking } from './_components/online-booking';
import { PoliciesForm } from './_components/policies-form';
import { ProfileForm } from './_components/profile-form';
import { RemindersForm } from './_components/reminders-form';
import { Team } from './_components/team';

export const metadata: Metadata = { title: 'Settings' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function SettingsPage() {
  const { business } = await requireBusiness('owner', 'admin');
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeading>Settings</PageHeading>
      <FailedEmailsSection business={business} />
      <OnlineBookingSection business={business} />
      <ProfileSection business={business} />
      <PoliciesSection business={business} />
      <RemindersSection business={business} />
      <TeamSection business={business} />
    </div>
  );
}

async function OnlineBookingSection({ business: { id, slug } }: { business: BusinessResponse }) {
  const setup = await loadSetup(id);
  const step = nextStep(setup);
  return (
    <OnlineBooking
      key={id}
      businessId={id}
      isPublished={setup.isPublished}
      missingStep={step === LAST_STEP ? undefined : step}
      url={new URL(`/b/${slug}`, getEnv().WEB_URL).toString()}
    />
  );
}

async function ProfileSection({ business: { id } }: { business: BusinessResponse }) {
  const [profile, { services }] = await Promise.all([
    api(`/businesses/${id}/profile`, { response: profileResponseSchema }),
    api(`/businesses/${id}/services`, { response: serviceListResponseSchema }),
  ]);
  const { host } = new URL(getEnv().WEB_URL);
  return (
    <ProfileForm
      // After switching the business, the form must not keep what was typed.
      key={id}
      profile={profile}
      prices={services.filter(({ priceMinor }) => priceMinor > 0).length}
      timezones={timezones}
      currencies={currencies}
      addressPrefix={`${host}/b/`}
    />
  );
}

async function PoliciesSection({ business: { id } }: { business: BusinessResponse }) {
  const policies = await api(`/businesses/${id}/policies`, { response: policiesSchema });
  return <PoliciesForm key={id} businessId={id} saved={policies} />;
}

async function RemindersSection({ business: { id } }: { business: BusinessResponse }) {
  const { offsetsMin } = await api(`/businesses/${id}/reminders`, { response: remindersSchema });
  return <RemindersForm key={id} businessId={id} saved={offsetsMin} />;
}

const emailNames: Record<NotificationType, string> = {
  ...{ confirmation: 'Confirmation', reminder: 'Reminder' },
  ...{ rescheduled: 'New time', cancelled: 'Cancellation' },
};

async function FailedEmailsSection({ business }: { business: BusinessResponse }) {
  const { id, timezone } = business;
  const failed = await loadFailedEmails(id);
  const today = dateIn(timezone, new Date());
  return (
    <FailedEmails
      key={id}
      businessId={id}
      emails={failed.map(({ id: emailId, type, recipient, service, staff, ...email }) => {
        const startsAt = new Date(email.startsAt);
        const day = formatDay(dateIn(timezone, startsAt), today, 'en-GB');
        const to = recipient.kind === 'customer' ? recipient.name : recipient.email;
        return {
          id: emailId,
          title: `${emailNames[type]} to ${to}`,
          appointment: `${service} with ${staff}, ${day}, ${formatTime(startsAt, timezone, 'en-GB')}`,
          phone: recipient.kind === 'customer' ? recipient.phone : null,
          reason: email.isAddressRefused
            ? 'The email address does not work.'
            : 'We tried several times, but sending did not work.',
        };
      })}
    />
  );
}

async function TeamSection({ business: { id, role, timezone } }: { business: BusinessResponse }) {
  const [{ members }, { invitations }] = await Promise.all([
    api(`/businesses/${id}/members`, { response: memberListResponseSchema }),
    api(`/businesses/${id}/invitations`, { response: invitationListResponseSchema }),
  ]);
  const owners = members.filter((member) => member.role === 'owner').length;
  const day = (iso: string) => formatDate(iso, timezone, 'en-GB');
  return (
    <Team
      businessId={id}
      members={members.map((member) => ({
        id: member.id,
        email: member.email,
        role: member.role,
        isYou: member.isYou,
        joined: day(member.joinedAt),
        actions: teamActions(role, member, owners),
      }))}
      invitations={invitations.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        isExpired: invitation.isExpired,
        expires: day(invitation.expiresAt),
      }))}
    />
  );
}
