'use client';

import { useRef, useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import type { MeResponse } from '@bookly/shared';
import {
  CalendarClockIcon,
  CalendarDaysIcon,
  ChartColumnIcon,
  ChevronsUpDownIcon,
  DoorOpenIcon,
  IdCardIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  ScissorsIcon,
  SettingsIcon,
  UsersRoundIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { leaveBusiness, switchBusiness } from '../_lib/actions';
import { BusinessLogo } from '@/components/business/business-logo';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn, focusRing } from '@/lib/cn';
import { roleNames, sectionLabel, sectionsFor, type Section } from '../_lib/dashboard-menu';
import { START_PAGE } from '@/lib/auth/redirect';
import { useFreshPage } from '@/hooks/use-fresh-page';

export type MenuBusiness = Pick<
  MeResponse['businesses'][number],
  'id' | 'name' | 'role' | 'logoUrl'
>;

const icons: Record<Section, LucideIcon> = {
  calendar: CalendarDaysIcon,
  customers: UsersRoundIcon,
  services: ScissorsIcon,
  staff: IdCardIcon,
  analytics: ChartColumnIcon,
  settings: SettingsIcon,
};

interface DashboardMenuProps {
  email: string;
  businesses: MenuBusiness[];
  current: MenuBusiness;
}

export function DashboardMenu(props: DashboardMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <header className="sticky top-0 z-40 flex items-center gap-gutter-sm bg-surface-container-lowest px-gutter-md py-gutter-sm lg:hidden">
        <div className="min-w-0 flex-1">
          <BusinessSwitcher {...props} />
        </div>
        <DialogPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
          <DialogPrimitive.Trigger
            render={<Button variant="neutral" size="icon" aria-label="Open menu" />}
          >
            <MenuIcon />
          </DialogPrimitive.Trigger>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-inverse-surface/50 transition-opacity duration-[220ms] ease-enter data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:opacity-0" />
            <DialogPrimitive.Popup className="fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col gap-gutter-lg overflow-y-auto bg-surface-container-lowest p-gutter-md outline-none transition-transform duration-[220ms] ease-enter data-ending-style:translate-x-full data-ending-style:duration-150 data-ending-style:ease-exit data-starting-style:translate-x-full">
              <div className="flex items-center justify-between pl-gutter-md">
                <DialogPrimitive.Title className="text-headline-md">Menu</DialogPrimitive.Title>
                <DialogPrimitive.Close
                  render={<Button variant="ghost" size="icon" aria-label="Close menu" />}
                >
                  <XIcon />
                </DialogPrimitive.Close>
              </div>
              <Sections role={props.current.role} onNavigate={() => setIsOpen(false)} />
            </DialogPrimitive.Popup>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </header>
      <header className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-gutter-lg overflow-y-auto bg-surface-container-lowest p-page-margin lg:flex">
        <BusinessSwitcher {...props} />
        <Sections role={props.current.role} />
      </header>
    </>
  );
}

function Sections({ role, onNavigate }: { role: MenuBusiness['role']; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-gutter-xs">
      {sectionsFor(role).map((section) => {
        const href = `/app/${section}` as const;
        const isCurrent = pathname === href || pathname.startsWith(`${href}/`);
        const Icon = section === 'staff' && role === 'staff' ? CalendarClockIcon : icons[section];
        return (
          <Link
            key={section}
            href={href}
            aria-current={isCurrent ? 'page' : undefined}
            {...(onNavigate && { onClick: onNavigate })}
            className={cn(
              'flex h-control-height shrink-0 items-center gap-gutter-md rounded-tile px-gutter-md text-label-lg transition-colors duration-150 ease-enter',
              isCurrent ? 'bg-primary text-on-primary' : 'text-on-surface hover:bg-accent',
              focusRing,
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            {sectionLabel(section, role)}
          </Link>
        );
      })}
    </nav>
  );
}

function BusinessSwitcher({ email, businesses, current }: DashboardMenuProps) {
  const router = useRouter();
  // Not the same page: the role in the other business may not include it.
  const [goTo, setGoTo] = useState<string>();
  useFreshPage(goTo);
  const [isLeaving, setIsLeaving] = useState(false);
  const isCreating = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const signOutForm = useRef<HTMLFormElement>(null);
  return (
    <>
      <DropdownMenu
        // Not before the menu is gone, or it would show up again on the way back.
        onOpenChangeComplete={(isOpen) => {
          if (isOpen || !isCreating.current) return;
          isCreating.current = false;
          router.push('/onboarding');
        }}
      >
        <form ref={signOutForm} action="/auth/signout" method="post" hidden />
        <DropdownMenuTrigger
          ref={trigger}
          className={cn(
            'flex min-h-control-height w-full cursor-pointer items-center gap-gutter-md rounded-tile p-gutter-xs text-left hover:bg-accent',
            focusRing,
          )}
        >
          <BusinessLogo name={current.name} src={current.logoUrl} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-label-lg">{current.name}</span>
            <span className="block text-label-md text-on-surface-variant">
              {roleNames[current.role]}
            </span>
          </span>
          <ChevronsUpDownIcon className="size-4 shrink-0" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-72 max-w-[calc(100vw-2rem)]">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Your businesses</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={current.id}
              onValueChange={async (id: string) => {
                await switchBusiness(id);
                setGoTo(START_PAGE);
              }}
            >
              {businesses.map(({ id, name }) => (
                <DropdownMenuRadioItem key={id} value={id} closeOnClick>
                  <span className="min-w-0 truncate">{name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
          <DropdownMenuItem onClick={() => (isCreating.current = true)}>
            <PlusIcon aria-hidden /> Create a business
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setIsLeaving(true)}>
            <DoorOpenIcon aria-hidden /> Leave this business
          </DropdownMenuItem>
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate pt-gutter-lg">{email}</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => signOutForm.current?.requestSubmit()}>
              <LogOutIcon aria-hidden /> Sign out
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={isLeaving}
        onOpenChange={setIsLeaving}
        title={`Leave ${current.name}?`}
        confirmLabel="Leave"
        pendingLabel="Leaving…"
        cancelLabel="Stay"
        onConfirm={async () => {
          const problem = await leaveBusiness(current.id);
          if (!problem) setGoTo(START_PAGE);
          return problem;
        }}
        returnFocusTo={trigger}
      >
        You lose access at once. To come back, someone has to invite you again.
      </ConfirmDialog>
    </>
  );
}
