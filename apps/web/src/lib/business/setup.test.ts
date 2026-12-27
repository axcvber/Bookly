import { expect, it } from 'vitest';
import { nextStep } from './setup';

it.each([
  [false, false, '/onboarding/services'],
  // Everyone was archived with the services, or offers only archived ones.
  [false, true, '/onboarding/services'],
  [true, false, '/onboarding/staff'],
  [true, true, '/onboarding/publish'],
])('continues where something is missing (%s, %s)', (hasServices, hasStaff, path) => {
  expect(nextStep({ isPublished: false, hasServices, hasStaff })).toBe(path);
});
