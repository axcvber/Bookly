/** In calendar order. They repeat when there are more staff than colours. */
export const staffColors = ['blue', 'violet', 'berry', 'orange', 'gold'] as const;
export type StaffColor = (typeof staffColors)[number];

export function staffColor(index: number): StaffColor {
  return staffColors[index % staffColors.length] ?? 'blue';
}

// Written out in full, because Tailwind only finds complete class names.
export const staffClasses: Record<StaffColor, { dot: string; block: string; faded: string }> = {
  blue: {
    dot: 'bg-staff-blue',
    block: 'bg-staff-blue-container text-on-staff-blue-container',
    faded: 'bg-staff-blue-container/50 text-on-staff-blue-container',
  },
  violet: {
    dot: 'bg-staff-violet',
    block: 'bg-staff-violet-container text-on-staff-violet-container',
    faded: 'bg-staff-violet-container/50 text-on-staff-violet-container',
  },
  berry: {
    dot: 'bg-staff-berry',
    block: 'bg-staff-berry-container text-on-staff-berry-container',
    faded: 'bg-staff-berry-container/50 text-on-staff-berry-container',
  },
  orange: {
    dot: 'bg-staff-orange',
    block: 'bg-staff-orange-container text-on-staff-orange-container',
    faded: 'bg-staff-orange-container/50 text-on-staff-orange-container',
  },
  gold: {
    dot: 'bg-staff-gold',
    block: 'bg-staff-gold-container text-on-staff-gold-container',
    faded: 'bg-staff-gold-container/50 text-on-staff-gold-container',
  },
};
