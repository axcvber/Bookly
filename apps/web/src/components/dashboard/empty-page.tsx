import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { PageHeading } from '@/components/dashboard/page-heading';
import { EmptyState } from '@/components/ui/empty-state';

interface EmptyPageProps {
  /** Also the heading of the page. */
  section: string;
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}

/** For a section that later steps fill. */
export function EmptyPage({ section, icon, title, children }: EmptyPageProps) {
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeading>{section}</PageHeading>
      <EmptyState icon={icon} title={title}>
        {children}
      </EmptyState>
    </div>
  );
}
