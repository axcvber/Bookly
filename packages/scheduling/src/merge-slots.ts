import type { Slot } from './slots.js';

export interface SharedSlot extends Slot {
  /** Who is free then, in the order they were given. */
  staffIds: string[];
}

/** For "any available": each start time once, with everyone who is free. */
export function mergeSlots(staff: { staffId: string; slots: Slot[] }[]): SharedSlot[] {
  const byStart = new Map<number, SharedSlot>();
  for (const { staffId, slots } of staff) {
    for (const slot of slots) {
      const shared = byStart.get(slot.startsAt.getTime());
      if (shared) shared.staffIds.push(staffId);
      else byStart.set(slot.startsAt.getTime(), { ...slot, staffIds: [staffId] });
    }
  }
  return [...byStart.values()].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
