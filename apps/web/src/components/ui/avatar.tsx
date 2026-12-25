'use client';

import { Avatar as AvatarPrimitive } from '@base-ui/react/avatar';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

const avatarVariants = cva(
  'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary-container text-on-secondary-container select-none',
  {
    variants: {
      size: {
        sm: 'size-9 text-label-md',
        default: 'size-10 text-label-md',
        lg: 'size-14 text-label-lg',
        xl: 'size-16 text-title-md',
      },
    },
    defaultVariants: { size: 'default' },
  },
);

interface AvatarProps extends VariantProps<typeof avatarVariants> {
  name: string;
  src?: string | undefined;
  className?: string;
}

/** Decorative: the name always stands next to it. */
function Avatar({ name, src, size, className }: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      aria-hidden
      className={cn(avatarVariants({ size }), className)}
    >
      {src && <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" />}
      <AvatarPrimitive.Fallback>{initials(name)}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = [words[0], words.length > 1 ? words.at(-1) : undefined];
  return letters.map((word) => [...(word ?? '')][0]?.toUpperCase() ?? '').join('');
}

export { Avatar };
