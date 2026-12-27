import type { Metadata } from 'next';
import { CenteredPage } from '@/components/auth/centered-page';
import { TextLink } from '@/components/ui/text-link';
import { currencies, timezones } from '@/components/business/region-options';
import { requireUser } from '@/lib/auth/session';
import { STEPS } from './_components/setup-page';
import { BusinessForm } from './_components/business-form';

export const metadata: Metadata = { title: 'Create a business' };

// The page arrives complete, without a placeholder.
export const instant = false;

/** The first step of the setup. The others need a business. */
export default async function OnboardingPage() {
  const { businesses } = await requireUser();
  const isFirst = businesses.length === 0;
  return (
    <CenteredPage>
      <div className="flex w-full max-w-md flex-col gap-gutter-lg">
        <p className="text-label-md text-on-surface-variant">Step 1 of {STEPS}</p>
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
