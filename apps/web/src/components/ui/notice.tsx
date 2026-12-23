import type { ReactNode } from 'react';
import { CircleAlertIcon, InfoIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

interface NoticeProps {
  tone?: 'info' | 'error';
  title: string;
  children?: ReactNode;
  /** For example a button to try again */
  action?: ReactNode;
}

/** Says that something happened or went wrong, and what to do next. */
export function Notice({ tone = 'info', title, children, action }: NoticeProps) {
  const Icon = tone === 'error' ? CircleAlertIcon : InfoIcon;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-center gap-gutter-lg rounded-tile p-gutter-lg',
        tone === 'error'
          ? 'bg-error-container text-on-error-container'
          : 'bg-primary-tint text-on-primary-tint',
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden />
      <div className="min-w-40 flex-1">
        <p className="text-body-strong">{title}</p>
        {children && <p className="text-body-md">{children}</p>}
      </div>
      {action}
    </div>
  );
}
