import type { BusinessResponse } from '@bookly/shared';
import { describe, expect, it } from 'vitest';
import { pickBusiness } from './business-cookie';

const business = (id: string): BusinessResponse => ({
  id,
  name: id,
  slug: id,
  timezone: 'Europe/Copenhagen',
  currency: 'EUR',
  logoUrl: null,
  role: 'owner',
});

describe('pickBusiness', () => {
  const mine = [business('a'), business('b')];
  it('takes the chosen one, and the first for anything else', () => {
    expect(pickBusiness(mine, 'b')?.id).toBe('b');
    expect(pickBusiness(mine, 'someone-elses')?.id).toBe('a');
    expect(pickBusiness(mine, undefined)?.id).toBe('a');
    expect(pickBusiness([], 'a')).toBeUndefined();
  });
});
