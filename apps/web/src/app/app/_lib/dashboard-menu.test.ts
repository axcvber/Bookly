import { expect, it } from 'vitest';
import { sectionsFor } from './dashboard-menu';

it('shows staff only the calendar and the staff page', () => {
  expect(sectionsFor('staff')).toEqual(['calendar', 'staff']);
  expect(sectionsFor('admin')).toHaveLength(6);
  expect(sectionsFor('owner')).toHaveLength(6);
});
