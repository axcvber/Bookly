import Link from 'next/link';
import { PageHeading } from '@/components/dashboard/page-heading';
import { cn, focusRing } from '@/lib/cn';

const pages = [
  { href: '/app/settings', label: 'General' },
  { href: '/app/settings/team', label: 'Team' },
] as const;

/** The heading of every page of the settings, with links to the others. */
export function SettingsHeading({ current }: { current: (typeof pages)[number]['label'] }) {
  return (
    <PageHeading
      actions={
        <nav aria-label="Settings" className="flex rounded-tile bg-surface-container p-1">
          {pages.map(({ href, label }) => (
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
