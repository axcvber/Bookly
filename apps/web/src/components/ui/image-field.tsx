'use client';

import { useId, useRef, type ReactNode } from 'react';
import { CircleAlertIcon, ImageIcon, UploadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

interface ImageFieldProps {
  label: string;
  description: ReactNode;
  src: string | null;
  /** The shape of the preview */
  shape: 'square' | 'wide';
  onChoose: (file: File) => void;
  onRemove: () => void;
  pendingLabel?: string | false | undefined;
  error?: string | undefined;
}

/** Shows an image and lets people choose, replace or remove it. */
export function ImageField({
  label,
  description,
  src,
  shape,
  onChoose,
  onRemove,
  pendingLabel,
  error,
}: ImageFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const box = cn('h-20 shrink-0 rounded-tile', shape === 'square' ? 'w-20' : 'w-40');
  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
      <span id={`${id}-label`} className="text-label-md">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-gutter-md">
        {src ? (
          // Already small, and next/image would need the address when the app is built.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={`Your ${label.toLowerCase()}`}
            className={cn(
              box,
              'bg-surface-container',
              shape === 'square' ? 'object-contain' : 'object-cover',
            )}
          />
        ) : (
          <span
            className={cn(
              box,
              'flex items-center justify-center bg-surface-container text-on-surface-variant',
            )}
            aria-hidden
          >
            <ImageIcon className="size-6" />
          </span>
        )}
        <div className="flex flex-wrap gap-gutter-sm">
          <Button
            ref={choose}
            variant="neutral"
            pendingLabel={pendingLabel}
            aria-describedby={cn(`${id}-description`, error && `${id}-error`)}
            onClick={() => input.current?.click()}
          >
            <UploadIcon aria-hidden />
            {src ? 'Replace' : 'Choose'}
            <span className="sr-only"> {label.toLowerCase()}</span>
          </Button>
          {src && (
            <Button
              variant="ghost"
              disabled={Boolean(pendingLabel)}
              onClick={() => {
                onRemove();
                // This button disappears.
                choose.current?.focus();
              }}
            >
              Remove<span className="sr-only"> {label.toLowerCase()}</span>
            </Button>
          )}
        </div>
      </div>
      {/* The button above opens it. */}
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label={`File for the ${label.toLowerCase()}`}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // So that choosing the same file again also counts as a change.
          event.target.value = '';
          if (file) onChoose(file);
        }}
      />
      <p id={`${id}-description`} className="text-label-md text-on-surface-variant">
        {description}
      </p>
      {error && (
        <p id={`${id}-error`} role="alert" className="flex gap-1.5 text-label-md text-error">
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}
