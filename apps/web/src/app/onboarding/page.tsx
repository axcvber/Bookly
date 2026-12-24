import type { Metadata } from 'next';
import { CenteredPage } from '@/components/auth/centered-page';
import { TextLink } from '@/components/ui/text-link';
import { requireUser } from '@/lib/session';
import { BusinessForm } from './business-form';

export const metadata: Metadata = { title: 'Create a business' };

// The page arrives complete, without a placeholder.
export const instant = false;

const timezones = [...Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC'), 'UTC'];
const names = new Intl.DisplayNames('en', { type: 'currency' });
const currencies = Intl.supportedValuesOf('currency').map((value) => ({
  value,
  label: `${value} – ${names.of(value)}`,
}));

/** The guided setup comes in step 3.8. */
export default async function OnboardingPage() {
  const { businesses } = await requireUser();
  const isFirst = businesses.length === 0;
  return (
    <CenteredPage>
      <div className="flex w-full max-w-md flex-col gap-gutter-lg">
        <BusinessForm timezones={timezones} currencies={currencies} isFirst={isFirst} />
        {!isFirst && (
          <TextLink href="/app/calendar" className="self-center">
            Back to the calendar
          </TextLink>
        )}
      </div>
    </CenteredPage>
  );
}
