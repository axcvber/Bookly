import { profileResponseSchema } from '@bookly/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { api, requireBusiness } from '@/lib/auth/session';
import { loadSetup } from '@/lib/business/load-setup';
import { LAST_STEP, nextStep } from '@/lib/business/setup';
import { getEnv } from '@/lib/server-env';
import { PublishForm } from '../_components/publish-form';
import { Published } from '../_components/published';
import { SetupPage } from '../_components/setup-page';

export const metadata: Metadata = { title: 'Publish your booking page' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function PublishStep() {
  const {
    business: { id },
  } = await requireBusiness('owner', 'admin');
  const [setup, profile] = await Promise.all([
    loadSetup(id),
    api(`/businesses/${id}/profile`, { response: profileResponseSchema }),
  ]);
  const { WEB_URL } = getEnv();
  if (setup.isPublished) {
    return <Published url={new URL(`/b/${profile.slug}`, WEB_URL).toString()} />;
  }
  const next = nextStep(setup);
  if (next !== LAST_STEP) redirect(next);
  return (
    <SetupPage
      step={4}
      title="Your booking page"
      description="Check the address and how customers can reach you. Then publish it."
      back="/onboarding/staff"
    >
      <PublishForm key={id} profile={profile} addressPrefix={`${new URL(WEB_URL).host}/b/`} />
    </SetupPage>
  );
}
