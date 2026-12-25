'use client';

import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { Notice } from '@/components/ui/notice';
import { cn } from '@/lib/cn';
import type { FormState } from '@/lib/forms/form-state';
import { keepValues } from '@/lib/forms/keep-values';

export interface FormProps {
  /** Both from `useSaveAction` or `useActionState`. */
  state: FormState;
  action: (form: FormData) => void;
  /** Runs instead of the action, for example to ask first. */
  onSubmit?: (form: FormData) => void;
  onChange?: (event: FormEvent<HTMLFormElement>) => void;
  /** Sent along, but not shown. */
  hidden?: Record<string, string>;
  /** The buttons. A general error is shown right above them. */
  footer: ReactNode;
  /** The fields */
  children: ReactNode;
  className?: string;
}

/** A form that keeps what was typed and goes to the first mistake. */
export function Form(props: FormProps) {
  const { state, action, onSubmit, onChange, hidden = {}, footer, children, className } = props;
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // The mistake can be out of view.
    if (state.fields) form.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus();
  }, [state]);
  return (
    <form
      ref={form}
      action={action}
      onSubmit={keepValues(onSubmit ?? action)}
      onChange={onChange}
      // Our own messages explain more than those of the browser.
      noValidate
      className={cn('flex flex-col gap-gutter-lg', className)}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      {state.error && <Notice tone="error" title={state.error} />}
      {footer}
    </form>
  );
}
