import type { SetupResponse } from '@bookly/shared';
import { CircleCheckIcon, CircleIcon } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { Panel } from '@/components/ui/panel';
import { cn } from '@/lib/cn';
import { nextStep } from '@/lib/business/setup';

/** Until customers can book online: what is done, and where to continue. */
export function SetupCard({ setup }: { setup: SetupResponse }) {
  const steps = [
    { name: 'Add your services', isDone: setup.hasServices },
    { name: 'Add someone customers can book', isDone: setup.hasStaff },
    { name: 'Publish your booking page', isDone: false },
  ];
  const isReady = setup.hasServices && setup.hasStaff;
  return (
    <Panel title={isReady ? 'Customers cannot book online yet' : 'Finish setting up'}>
      <ul className="flex flex-col gap-gutter-sm">
        {steps.map(({ name, isDone }) => {
          const Icon = isDone ? CircleCheckIcon : CircleIcon;
          return (
            <ListRow key={name}>
              <Icon
                className={cn(
                  'size-5 shrink-0',
                  isDone ? 'text-primary-strong' : 'text-on-surface-variant',
                )}
                aria-hidden
              />
              <span className="min-w-0 flex-1 text-body-strong">
                {name}
                {isDone && <span className="sr-only"> (done)</span>}
              </span>
            </ListRow>
          );
        })}
      </ul>
      <Link href={nextStep(setup)} className={buttonVariants({ className: 'self-start' })}>
        {isReady ? 'Check and publish' : 'Continue setup'}
      </Link>
    </Panel>
  );
}
