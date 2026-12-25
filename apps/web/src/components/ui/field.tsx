'use client';

import { useId, type ComponentProps, type ReactNode } from 'react';
import { CircleAlertIcon } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/cn';

interface ControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

interface FieldProps extends Omit<ComponentProps<'div'>, 'children'> {
  label: ReactNode;
  description?: ReactNode;
  /** Says what is wrong and how to fix it. */
  error?: ReactNode;
  /** Pass the props on to the input, so that screen readers read everything. */
  children: (control: ControlProps) => ReactNode;
}

function Field({ label, description, error, children, className, ...props }: FieldProps) {
  const id = useId();
  const describedBy = [description && `${id}-description`, error && `${id}-error`]
    .filter(Boolean)
    .join(' ');
  return (
    <div data-slot="field" className={cn('flex flex-col gap-2', className)} {...props}>
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        ...(describedBy && { 'aria-describedby': describedBy }),
        ...(error ? { 'aria-invalid': true as const } : {}),
      })}
      {description && (
        <p id={`${id}-description`} className="text-label-md text-on-surface-variant">
          {description}
        </p>
      )}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

/** Read out as soon as it appears. */
function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="flex gap-1.5 text-label-md text-error">
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

export { Field, FieldError };
