'use client';

import { useState } from 'react';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

interface CopyFieldProps {
  label: string;
  value: string;
  /** For example "Copy link" */
  copyLabel: string;
}

function CopyField({ label, value, copyLabel }: CopyFieldProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      // The browser can refuse it. The text can still be selected by hand.
      setState('failed');
    }
  };
  return (
    <div className="flex flex-col gap-gutter-md">
      <Field
        label={label}
        error={state === 'failed' && 'Copying did not work. Select the text and copy it yourself.'}
      >
        {(control) => (
          <Input
            {...control}
            readOnly
            value={value}
            className="bg-surface-container"
            onFocus={(event) => event.target.select()}
          />
        )}
      </Field>
      <Button onClick={copy}>
        {state === 'copied' ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {state === 'copied' ? 'Copied' : copyLabel}
      </Button>
      <span role="status" className="sr-only">
        {state === 'copied' && 'Copied'}
      </span>
    </div>
  );
}

export { CopyField };
