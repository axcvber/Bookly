import { cn } from '@/lib/cn';

interface BusinessLogoProps {
  name: string;
  src?: string | null | undefined;
  size?: 'default' | 'lg';
}

/** Decorative: the name always stands next to it. Without a logo, its first letter. */
export function BusinessLogo({ name, src, size = 'default' }: BusinessLogoProps) {
  const box = cn('shrink-0 rounded-tile', size === 'lg' ? 'size-14' : 'size-10');
  if (src) {
    // Already small, and next/image would need the address when the app is built.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={cn(box, 'object-contain')} />;
  }
  return (
    <span
      className={cn(
        box,
        'flex items-center justify-center bg-primary text-on-primary',
        size === 'lg' ? 'text-headline-md' : 'text-title-md',
      )}
      aria-hidden
    >
      {[...name.trim()][0]?.toUpperCase()}
    </span>
  );
}
