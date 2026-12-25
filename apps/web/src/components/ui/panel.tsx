import { useId, type ReactNode, type Ref } from 'react';

interface PanelProps {
  title: string;
  /** False when the page already says it. Screen readers still get the title. */
  showTitle?: boolean;
  /** To move the focus here when a part of the panel is gone. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Next to the title */
  actions?: ReactNode;
  children: ReactNode;
}

/** A white section of a page. */
export function Panel({ title, showTitle = true, titleRef, actions, children }: PanelProps) {
  const id = useId();
  return (
    <section
      {...(showTitle ? { 'aria-labelledby': id } : { 'aria-label': title })}
      className="flex flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad"
    >
      {showTitle && (
        <div className="flex items-center justify-between gap-gutter-md">
          <h2
            id={id}
            ref={titleRef}
            tabIndex={titleRef ? -1 : undefined}
            className="min-w-0 text-headline-md wrap-anywhere outline-none"
          >
            {title}
          </h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
