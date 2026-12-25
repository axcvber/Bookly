/** What a business has until it chooses another one: --color-primary in tokens.css. */
export const DEFAULT_ACCENT = '#005136';

export const accentPresets = [
  { value: DEFAULT_ACCENT, label: 'Deep Jade' },
  { value: '#1d4ed8', label: 'Blue' },
  { value: '#6d28d9', label: 'Violet' },
  { value: '#a3195b', label: 'Berry' },
  { value: '#b3401c', label: 'Terracotta' },
  { value: '#f2b705', label: 'Amber' },
  { value: '#e88fa2', label: 'Rose' },
  { value: '#303031', label: 'Charcoal' },
];

export const isAccent = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value);
