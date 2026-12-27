import { describe, expect, it } from 'vitest';
import { arrangeColumn, hoursBetween, place } from './calendar-layout';

const entry = (id: string, start: number, end: number, isCancelled = false) => ({
  id,
  start,
  end,
  isCancelled,
});

it('places an entry by its real start and end', () => {
  expect(place({ start: 540, end: 600 }, 480)).toEqual({ top: 120, height: 120 });
  expect(place({ start: 690, end: 705 }, 480)).toEqual({ top: 420, height: 30 });
});

it('lists the full hours, also when the day starts in between', () => {
  expect(hoursBetween(480, 660)).toEqual([480, 540, 600, 660]);
  expect(hoursBetween(510, 659)).toEqual([540, 600]);
});

describe('arrangeColumn', () => {
  it('gives normal appointments the full width', () => {
    const { blocks, cancelled } = arrangeColumn([entry('a', 540, 600), entry('b', 600, 660)]);
    expect(blocks.map(({ entry: { id }, isNarrow }) => [id, isNarrow])).toEqual([
      ['a', false],
      ['b', false],
    ]);
    expect(cancelled).toEqual([]);
  });

  it('makes room next to a cancelled one, but not for one that only touches it', () => {
    const { blocks } = arrangeColumn([
      entry('cancelled', 540, 600, true),
      entry('same time', 570, 630),
      entry('right after', 600, 660),
    ]);
    expect(blocks.map(({ isNarrow }) => isNarrow)).toEqual([true, false]);
  });

  it('puts overlapping cancellations together', () => {
    const { cancelled } = arrangeColumn([
      entry('late', 700, 760, true),
      entry('second', 570, 640, true),
      entry('first', 540, 600, true),
    ]);
    expect(cancelled.map((s) => [s.start, s.end, s.entries.map(({ id }) => id)])).toEqual([
      [540, 640, ['first', 'second']],
      [700, 760, ['late']],
    ]);
  });

  it('shrinks a cancelled one only while something else needs its time', () => {
    const isNarrow = (other: object[], timeOff?: { start: number; end: number }[]) =>
      arrangeColumn(
        [entry('cancelled', 600, 645, true), ...(other as ReturnType<typeof entry>[])],
        timeOff,
      ).cancelled[0]?.isNarrow;
    expect(isNarrow([])).toBe(false);
    expect(isNarrow([entry('before', 540, 600)])).toBe(false);
    expect(isNarrow([entry('same time', 600, 645)])).toBe(true);
    expect(isNarrow([{ ...entry('buffer', 540, 600), bufferMinutes: 15 }])).toBe(true);
    expect(isNarrow([{ ...entry('before', 645, 700), bufferBeforeMinutes: 5 }])).toBe(true);
    expect(isNarrow([], [{ start: 630, end: 700 }])).toBe(true);
  });

  it('keeps a no-show as it is until someone else has its time', () => {
    const noShow = { ...entry('no-show', 600, 660), isNoShow: true, bufferMinutes: 15 };
    const alone = arrangeColumn([noShow, entry('after', 660, 700)]);
    expect(alone.blocks.map((block) => block.entry.id)).toEqual(['no-show', 'after']);
    expect(alone.cancelled).toEqual([]);

    const { blocks, cancelled } = arrangeColumn([noShow, entry('walk-in', 610, 640)]);
    expect(blocks).toMatchObject([{ entry: { id: 'walk-in' }, isNarrow: true }]);
    expect(cancelled).toMatchObject([{ start: 600, end: 660, isNarrow: true }]);
  });
});
