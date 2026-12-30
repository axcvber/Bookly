import {
  dateIn,
  policiesSchema,
  profileResponseSchema,
  remindersSchema,
  serviceListResponseSchema,
  type BusinessResponse,
  type FailedNotificationsResponse,
  type NotificationType,
} from '@bookly/shared';
import type { Metadata } from 'next';
import { countries, currencies, timezones } from '@/components/business/region-options';
import { loadFailedEmails } from '@/lib/business/load-failed-emails';
import { loadSetup } from '@/lib/business/load-setup';
import { LAST_STEP, nextStep } from '@/lib/business/setup';
import { formatDay, formatDays, formatTime } from '@/lib/format';
import { getEnv } from '@/lib/server-env';
import { api, requireBusiness } from '@/lib/auth/session';
import { FailedEmails } from './_components/failed-emails';
import { OnlineBooking } from './_components/online-booking';
import { PoliciesForm } from './_components/policies-form';
import { ProfileForm } from './_components/profile-form';
import { RemindersForm } from './_components/reminders-form';
import { SettingsHeading } from './_components/settings-heading';

export const metadata: Metadata = { title: 'Settings' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function SettingsPage() {
  const { business } = await requireBusiness('owner', 'admin');
  return (
    <div className="flex flex-col gap-gutter-lg">
      <SettingsHeading current="General" role={business.role} />
      <FailedEmailsSection business={business} />
      <OnlineBookingSection business={business} />
      <ProfileSection business={business} />
      <PoliciesSection business={business} />
      <RemindersSection business={business} />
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
      countries={countries}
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
  ...{ rescheduled: 'New time', cancelled: 'Cancellation', invitation: 'Invitation' },
  ...{ time_off_requested: 'Request for time off', time_off_approved: 'Approved time off' },
  time_off_declined: 'Declined time off',
};

async function FailedEmailsSection({ business }: { business: BusinessResponse }) {
  const { id, timezone } = business;
  const failed = await loadFailedEmails(id);
  const today = dateIn(timezone, new Date());
  const describe = (about: FailedNotificationsResponse['notifications'][number]['about']) => {
    if (about.kind === 'invitation') return 'To join your team';
    if (about.kind === 'time_off') {
      return `${about.staff}, ${formatDays(about.startsOn, about.endsOn, today, 'en-GB')}`;
    }
    const startsAt = new Date(about.startsAt);
    const day = formatDay(dateIn(timezone, startsAt), today, 'en-GB');
    const time = formatTime(startsAt, timezone, 'en-GB');
    return `${about.service} with ${about.staff}, ${day}, ${time}`;
  };
  return (
    <FailedEmails
      key={id}
      businessId={id}
      emails={failed.map(({ id: emailId, type, recipient, about, isAddressRefused }) => ({
        id: emailId,
        title: `${emailNames[type]} to ${recipient.kind === 'customer' ? recipient.name : recipient.email}`,
        about: describe(about),
        phone: recipient.kind === 'customer' ? recipient.phone : null,
        reason: isAddressRefused
          ? 'The email address does not work.'
          : 'We tried several times, but sending did not work.',
      }))}
    />
  );
}
