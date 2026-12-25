import { accentTokens } from '@/lib/theme/accent';

/**
 * Applies the accent colour of a business to the whole page, dialogs included.
 * Safe in a style tag: accentTokens() only accepts and returns #rrggbb.
 */
export function AccentStyle({ color }: { color: string }) {
  const rules = Object.entries(accentTokens(color)).map(([name, value]) => `${name}:${value}`);
  return <style>{`:root{${rules.join(';')}}`}</style>;
}
