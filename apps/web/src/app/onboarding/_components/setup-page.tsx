import type { ReactNode } from 'react';
import { ArrowLeftIcon } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants, Button } from '@/components/ui/button';
import { TextLink } from '@/components/ui/text-link';
import { START_PAGE } from '@/lib/auth/redirect';

export const STEPS = 4;

interface SetupPageProps {
  step: number;
  title: string;
  description: string;
  children: ReactNode;
  back?: string;
  /** Where Continue leads, or what is missing first */
  next?: { href: string } | { missing: string };
}

/** One step of the guided setup. Everything is saved at once, so people can leave. */
export function SetupPage(props: SetupPageProps) {
  const { step, title, description, children, back, next } = props;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-section px-page-margin py-section">
      <header className="flex items-center justify-between gap-gutter-md">
        <span className="text-headline-lg text-primary-strong">Bookly</span>
        <TextLink href={START_PAGE} className="flex min-h-11 items-center">
          Finish later
        </TextLink>
      </header>
      <main className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col gap-gutter-sm">
          <p className="text-label-md text-on-surface-variant">
            Step {step} of {STEPS}
          </p>
          <h1 className="text-headline-lg">{title}</h1>
          <p className="text-body-md text-on-surface-variant">{description}</p>
        </div>
        {children}
        {(back ?? next) && (
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            {back && (
              <Link href={back} className={buttonVariants({ variant: 'surface' })}>
                <ArrowLeftIcon aria-hidden />
                Back
              </Link>
            )}
            {next &&
              ('href' in next ? (
                <Link href={next.href} className={buttonVariants({ className: 'ml-auto' })}>
                  Continue
                </Link>
              ) : (
                <div className="ml-auto flex flex-wrap items-center justify-end gap-gutter-md">
                  <p id="missing" className="text-label-md text-on-surface-variant">
                    {next.missing}
                  </p>
                  <Button disabled aria-describedby="missing">
                    Continue
                  </Button>
                </div>
              ))}
          </div>
        )}
      </main>
    </div>
  );
}
