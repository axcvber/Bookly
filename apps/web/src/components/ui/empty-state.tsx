import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-gutter-sm rounded-panel bg-surface-container-lowest px-panel-pad py-section text-center">
      <Icon className="size-6 text-on-surface-variant" aria-hidden />
      <p className="text-title-md">{title}</p>
      {children && <p className="max-w-sm text-body-md text-on-surface-variant">{children}</p>}
      {action && <div className="pt-gutter-sm">{action}</div>}
    </div>
  );
}
