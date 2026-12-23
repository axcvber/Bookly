import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn, focusRing } from '@/lib/cn';

const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-button text-label-lg select-none',
    'transition-[background-color,scale] duration-100 ease-out active:scale-[0.98]',
    'data-disabled:cursor-not-allowed data-disabled:bg-surface-container data-disabled:brightness-100 data-disabled:text-on-surface-variant/60 data-disabled:active:scale-100',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
    focusRing,
  ],
  {
    variants: {
      variant: {
        default: 'bg-primary text-on-primary hover:bg-primary-container',
        secondary: 'bg-primary-tint text-on-primary-tint hover:brightness-95',
        /** On white panels. */
        neutral: 'bg-surface-container text-on-surface hover:bg-accent',
        /** On the grey page, where neutral would disappear. */
        surface: 'bg-surface-container-lowest text-on-surface hover:bg-accent',
        destructive: 'bg-error-container text-on-error-container hover:brightness-95',
        ghost: 'text-on-surface hover:bg-accent data-disabled:bg-transparent',
        link: 'text-primary-strong underline-offset-4 hover:underline data-disabled:bg-transparent',
      },
      size: {
        default: 'h-control-height px-6',
        icon: 'size-control-height',
        inline: 'h-auto rounded-sm px-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

type ButtonProps = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /**
     * Shown while the action runs, for example "Saving…". The button then ignores
     * clicks but keeps the focus. There is no spinner: in this design nothing loops.
     */
    pendingLabel?: string | false | undefined;
  };

function Button({
  className,
  variant,
  size,
  pendingLabel,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const isPending = Boolean(pendingLabel);
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={Boolean(disabled) || isPending}
      focusableWhenDisabled={isPending}
      aria-busy={isPending || undefined}
      {...props}
    >
      {pendingLabel || children}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
