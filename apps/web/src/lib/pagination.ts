/** Records per page of each history of the vehicle page (refuels, maintenance, expenses). */
export const HISTORY_PAGE_SIZE = 20;

/** One page of a list, with what the pager shows. */
export interface Page<T> {
  /** Items of the page, in the order received. */
  items: T[];
  /** Effective page (1-based), already clamped to `[1, pageCount]`. */
  page: number;
  /** At least 1: an empty list has one empty page. */
  pageCount: number;
  /** 1-based position of the first item (0 when empty). */
  from: number;
  /** 1-based position of the last item (0 when empty). */
  to: number;
  total: number;
}

/**
 * Page `page` of `items`, already sorted and filtered: it does not reorder them. A page past either end
 * is clamped to the nearest one that exists, so a list that shrank still shows its last page.
 */
export function paginate<T>(items: readonly T[], page: number, size = HISTORY_PAGE_SIZE): Page<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pageCount);
  const start = (current - 1) * size;
  const pageItems = items.slice(start, start + size);
  return {
    items: pageItems,
    page: current,
    pageCount,
    from: pageItems.length === 0 ? 0 : start + 1,
    to: start + pageItems.length,
    total,
  };
}
