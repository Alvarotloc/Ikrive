import { useState } from 'react';
import { type Page, paginate } from './pagination';

/**
 * Current page of a history (`items` already sorted and filtered). Goes back to page 1 when `resetKey`
 * changes (e.g. the category filter) and, when the list shrinks under the current page, stays on the
 * last page that exists. The page is not kept between visits.
 */
export function usePage<T>(
  items: readonly T[],
  resetKey?: unknown,
): Page<T> & { setPage(page: number): void } {
  const [requested, setRequested] = useState(1);
  const [key, setKey] = useState(resetKey);
  let current = requested;
  // Adjusting the state during the render, like the category filter of the sections.
  if (!Object.is(key, resetKey)) {
    setKey(resetKey);
    setRequested(1);
    current = 1;
  }
  const page = paginate(items, current);
  // The list shrank under the requested page: keep the clamped one, so "previous" starts from it.
  if (page.page !== current) setRequested(page.page);
  return { ...page, setPage: setRequested };
}
