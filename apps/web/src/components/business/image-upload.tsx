'use client';

import { useState, useTransition, type ComponentProps } from 'react';
import { ImageField } from '@/components/ui/image-field';
import { resizeImage, type ImageUse } from '@/components/business/resize-image';

interface ImageUploadProps extends Pick<
  ComponentProps<typeof ImageField>,
  'label' | 'description' | 'src' | 'shape'
> {
  /** Decides how large it may stay. */
  use: ImageUse;
  /** Gets a form with the image as `file`. Both return what went wrong, or nothing. */
  onSave: (form: FormData) => Promise<string | undefined>;
  onRemove: () => Promise<string | undefined>;
}

/** An image that is saved as soon as it is chosen. */
export function ImageUpload({ use, onSave, onRemove, ...field }: ImageUploadProps) {
  const [error, setError] = useState<string>();
  const [pendingLabel, setPendingLabel] = useState<string>();
  const [isPending, start] = useTransition();
  const run = (label: string, change: () => Promise<string | undefined>) => {
    setPendingLabel(label);
    setError(undefined);
    start(async () => setError(await change()));
  };
  return (
    <ImageField
      {...field}
      error={error}
      pendingLabel={isPending && pendingLabel}
      onChoose={(file) =>
        run('Uploading…', async () => {
          const image = await resizeImage(file, use);
          if (!image) return 'This file cannot be opened as an image. Try a PNG or JPEG.';
          const form = new FormData();
          form.set('file', image);
          return onSave(form);
        })
      }
      onRemove={() => run('Removing…', onRemove)}
    />
  );
}
