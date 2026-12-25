import { useEffect, useRef, useState, useTransition } from 'react';
import type { MoveDirection } from '@bookly/shared';
import { move, type Kind } from './actions';

interface Movable {
  businessId: string;
  kind: Kind;
  id: string;
  name: string;
  index: number;
  count: number;
}

/** Moves an entry of a list, then keeps the focus on it and says where it is. */
export function useMove(item: Movable, announce: (message: string) => void) {
  const { businessId, kind, id, name, index, count } = item;
  const trigger = useRef<HTMLButtonElement>(null);
  const isMoving = useRef(false);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!isMoving.current) return;
    isMoving.current = false;
    // The browser drops the focus when React moves the row in the page.
    trigger.current?.focus();
    announce(`${name} is now ${index + 1} of ${count}`);
  }, [index, count, name, announce]);

  const start = (direction: MoveDirection) => {
    isMoving.current = true;
    startTransition(async () => setError(await move(businessId, kind, id, direction)));
  };
  return { trigger, error, start };
}
