import type { ReactNode, RefObject } from 'react';

interface SectionProps {
  title: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}

/** One part of a page for customers, with its heading. */
export function Section({ title, headingRef, children }: SectionProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-gutter-md">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-headline-md outline-none lg:text-headline-lg"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}
