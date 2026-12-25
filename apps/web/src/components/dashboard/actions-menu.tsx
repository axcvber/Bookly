'use client';

import type { ReactNode, RefObject } from 'react';
import type { MoveDirection } from '@bookly/shared';
import { ArrowDownIcon, ArrowUpIcon, EllipsisVerticalIcon, PencilIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/** Of the button, to give it the focus from elsewhere. */
export const actionsId = (id: string) => `actions-${id}`;

interface ActionsMenuProps {
  id: string;
  name: string;
  trigger: RefObject<HTMLButtonElement | null>;
  editLabel: string;
  onEdit: () => void;
  onMove: (direction: MoveDirection) => void;
  index: number;
  count: number;
  /** As in Button: surface on grey rows, neutral on white panels */
  variant?: 'surface' | 'neutral';
  /** The last entries */
  children: ReactNode;
}

/** The menu of an entry that can be edited and moved. */
export function ActionsMenu(props: ActionsMenuProps) {
  const { id, name, trigger, editLabel, onEdit, onMove, index, count, children } = props;
  const { variant = 'surface' } = props;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={actionsId(id)}
        ref={trigger}
        render={<Button variant={variant} size="icon" aria-label={`Actions for ${name}`} />}
      >
        <EllipsisVerticalIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onEdit}>
          <PencilIcon aria-hidden /> {editLabel}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index === 0} onClick={() => onMove('up')}>
          <ArrowUpIcon aria-hidden /> Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index === count - 1} onClick={() => onMove('down')}>
          <ArrowDownIcon aria-hidden /> Move down
        </DropdownMenuItem>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
