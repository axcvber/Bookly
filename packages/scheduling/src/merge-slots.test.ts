import { expect, it } from 'vitest';
import { mergeSlots } from './merge-slots.js';

const slot = (time: string) => ({
  startsAt: new Date(`2027-01-04T${time}:00Z`),
  endsAt: new Date(Date.parse(`2027-01-04T${time}:00Z`) + 1_800_000),
});

it('offers each time once, in order, with everyone who is free', () => {
  const merged = mergeSlots([
    { staffId: 'anna', slots: [slot('10:00'), slot('11:00')] },
    { staffId: 'ben', slots: [slot('09:00'), slot('11:00')] },
    { staffId: 'carl', slots: [] },
  ]);
  expect(merged).toEqual([
    { ...slot('09:00'), staffIds: ['ben'] },
    { ...slot('10:00'), staffIds: ['anna'] },
    { ...slot('11:00'), staffIds: ['anna', 'ben'] },
  ]);
});

it('offers nothing when nobody is free', () => {
  expect(mergeSlots([])).toEqual([]);
  expect(mergeSlots([{ staffId: 'anna', slots: [] }])).toEqual([]);
});
