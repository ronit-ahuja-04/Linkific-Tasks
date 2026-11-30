/** Page numbers with gaps for a pager: 1 … 4 5 6 … 12. */
export function pageList(current: number, last: number): (number | 'gap')[] {
  const pages = new Set([1, last, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= last).sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push('gap');
    out.push(p);
  });
  return out;
}

/** "Showing 11–20 of 43 entries" (or the empty wording). */
export function showing(
  page: number,
  size: number,
  shownCount: number,
  total: number,
  noun: string,
  plural = `${noun}s`,
) {
  if (total === 0) return `No ${plural} found`;
  const first = (page - 1) * size + 1;
  return `Showing ${first}–${first + shownCount - 1} of ${total} ${total === 1 ? noun : plural}`;
}

export interface Paged<T> {
  items: T[];
  total: number;
}
