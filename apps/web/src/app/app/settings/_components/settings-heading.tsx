import type { BusinessResponse } from '@bookly/shared';
import Link from 'next/link';
import { PageHeading } from '@/components/dashboard/page-heading';
import { cn, focusRing } from '@/lib/cn';

const pages = [
  { href: '/app/settings', label: 'General' },
  { href: '/app/settings/team', label: 'Team' },
  { href: '/app/settings/payments', label: 'Payments', isForOwners: true },
] as const;

interface SettingsHeadingProps {
  current: (typeof pages)[number]['label'];
  role: BusinessResponse['role'];
}

/** The heading of every page of the settings, with links to the others. */
export function SettingsHeading({ current, role }: SettingsHeadingProps) {
  const shown = pages.filter((page) => !('isForOwners' in page) || role === 'owner');
  return (
    <PageHeading
      actions={
        <nav aria-label="Settings" className="flex rounded-tile bg-surface-container p-1">
          {shown.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={label === current ? 'page' : undefined}
              className={cn(
                'flex h-11 items-center rounded-md px-gutter-lg text-label-lg transition-colors duration-150 ease-enter',
                label === current ? 'bg-primary text-on-primary' : 'hover:bg-accent',
                focusRing,
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
      }
    >
      Settings
    </PageHeading>
  );
}
