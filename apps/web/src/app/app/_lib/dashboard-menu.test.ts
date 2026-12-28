import { expect, it } from 'vitest';
import { sectionLabel, sectionsFor } from './dashboard-menu';

it('shows staff only the calendar and their schedule', () => {
  expect(sectionsFor('staff')).toEqual(['calendar', 'staff']);
  expect(sectionLabel('staff', 'staff')).toBe('Schedule');
  expect(sectionLabel('staff', 'admin')).toBe('Staff');
  expect(sectionsFor('admin')).toHaveLength(6);
  expect(sectionsFor('owner')).toHaveLength(6);
});
