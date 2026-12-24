import type { Metadata } from 'next';
import { SettingsIcon } from 'lucide-react';
import { EmptyPage } from '@/components/dashboard/empty-page';
import { requireBusiness } from '@/lib/session';

export const metadata: Metadata = { title: 'Settings' };

// The page arrives complete, without a placeholder.
export const instant = false;

export default async function SettingsPage() {
  await requireBusiness('owner', 'admin');
  return (
    <EmptyPage section="Settings" icon={SettingsIcon} title="No settings yet">
      Your business details, booking rules and team will show here.
    </EmptyPage>
  );
}
