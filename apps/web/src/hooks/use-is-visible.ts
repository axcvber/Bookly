import { useEffect, useState, type RefObject } from 'react';

/** Whether an element can be seen. True until the browser knows. */
export function useIsVisible(element: RefObject<HTMLElement | null>, exists = true): boolean {
  const [isVisible, setIsVisible] = useState(true);
  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      setIsVisible(entry?.isIntersecting ?? true),
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element, exists]);
  return isVisible;
}
