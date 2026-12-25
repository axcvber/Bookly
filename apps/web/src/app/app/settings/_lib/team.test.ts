import { expect, it } from 'vitest';
import { teamActions } from './team';

const member = (role: 'owner' | 'admin' | 'staff', isYou = false) => ({ role, isYou });
const all = ['owner', 'admin', 'staff'];

it.each([
  // me, them, roles to choose, can remove
  ['owner', 'owner', all, true],
  ['owner', 'admin', all, true],
  ['owner', 'staff', all, true],
  ['admin', 'owner', [], false],
  ['admin', 'admin', ['admin', 'staff'], true],
  ['admin', 'staff', ['admin', 'staff'], true],
  ['staff', 'owner', [], false],
  ['staff', 'admin', [], false],
  ['staff', 'staff', [], false],
] as const)('an %s can do the right things with an %s', (me, them, roles, canRemove) => {
  expect(teamActions(me, member(them), 2)).toEqual({ roles, canRemove });
});

it('keeps the last owner, and says why', () => {
  expect(teamActions('owner', member('owner', true), 1)).toEqual({
    roles: [],
    canRemove: false,
    reason: 'A business needs an owner',
  });
});

it('lets owners step down, but not admins, and nobody remove themselves', () => {
  expect(teamActions('owner', member('owner', true), 2)).toEqual({ roles: all, canRemove: false });
  expect(teamActions('admin', member('admin', true), 2)).toEqual({ roles: [], canRemove: false });
});
