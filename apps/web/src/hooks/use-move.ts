import { useEffect, useRef, useState, useTransition } from 'react';
import type { MoveDirection } from '@bookly/shared';

interface Movable {
  name: string;
  index: number;
  count: number;
  /** Returns what went wrong, or nothing. */
  move: (direction: MoveDirection) => Promise<string | undefined>;
  /** Tells screen readers what changed. */
  announce: (message: string) => void;
}

/** Moves an entry of a list, then keeps the focus on it and says where it is. */
export function useMove({ name, index, count, move, announce }: Movable) {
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
    startTransition(async () => setError(await move(direction)));
  };
  return { trigger, error, start };
}
