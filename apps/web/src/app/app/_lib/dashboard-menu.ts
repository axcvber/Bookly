import type { BusinessResponse } from '@bookly/shared';

type Role = BusinessResponse['role'];

const everyone: Role[] = ['owner', 'admin', 'staff'];
const managers: Role[] = ['owner', 'admin'];

/** Who sees which page, as in ARCHITECTURE.md §11. */
export const sections = {
  calendar: { label: 'Calendar', roles: everyone },
  customers: { label: 'Customers', roles: managers },
  services: { label: 'Services', roles: managers },
  staff: { label: 'Staff', roles: everyone },
  analytics: { label: 'Analytics', roles: managers },
  settings: { label: 'Settings', roles: managers },
} satisfies Record<string, { label: string; roles: Role[] }>;

export type Section = keyof typeof sections;

/** People with the role staff only find their own schedule there. */
export const sectionLabel = (section: Section, role: Role): string =>
  section === 'staff' && role === 'staff' ? 'Schedule' : sections[section].label;

export const sectionsFor = (role: Role): Section[] =>
  (Object.keys(sections) as Section[]).filter((key) => sections[key].roles.includes(role));

export const roleNames: Record<Role, string> = { owner: 'Owner', admin: 'Admin', staff: 'Staff' };
