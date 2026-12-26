/**
 * Epoch milliseconds, without the end itself. One may start exactly when another
 * ends, the same as in the constraint appointments_no_overlap.
 */
export interface Range {
  from: number;
  to: number;
}

/** In order, with those that touch or overlap joined and empty ones left out. */
export function merge(ranges: Range[]): Range[] {
  const merged: Range[] = [];
  for (const range of ranges.toSorted((a, b) => a.from - b.from)) {
    if (range.from >= range.to) continue;
    const last = merged.at(-1);
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to);
    else merged.push({ ...range });
  }
  return merged;
}

/** What is left of the first ranges, in order. */
export function subtract(ranges: Range[], taken: Range[]): Range[] {
  const blocks = merge(taken);
  return merge(ranges).flatMap(({ from, to }) => {
    const left: Range[] = [];
    let start = from;
    for (const block of blocks) {
      if (block.to <= start) continue;
      if (block.from >= to) break;
      left.push({ from: start, to: block.from });
      start = block.to;
    }
    left.push({ from: start, to });
    return left.filter((range) => range.from < range.to);
  });
}
