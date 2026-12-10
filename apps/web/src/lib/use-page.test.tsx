import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePage } from './use-page';

const range = (length: number) => Array.from({ length }, (_, index) => index + 1);

describe('usePage', () => {
  it('starts on the first page and moves to the requested one', () => {
    const items = range(45);
    const { result } = renderHook(() => usePage(items));
    expect(result.current).toMatchObject({ page: 1, from: 1, to: 20, pageCount: 3 });

    act(() => result.current.setPage(3));
    expect(result.current).toMatchObject({ page: 3, from: 41, to: 45, items: [41, 42, 43, 44, 45] });
  });

  it('goes back to the first page when the reset key changes', () => {
    const items = range(45);
    const { result, rerender } = renderHook(({ filter }) => usePage(items, filter), {
      initialProps: { filter: 'all' },
    });
    act(() => result.current.setPage(2));
    rerender({ filter: 'all' });
    expect(result.current.page).toBe(2);

    rerender({ filter: 'tires' });
    expect(result.current.page).toBe(1);
  });

  it('stays on the last page that exists when the list shrinks', () => {
    const { result, rerender } = renderHook(({ items }) => usePage(items), {
      initialProps: { items: range(41) },
    });
    act(() => result.current.setPage(3));
    expect(result.current.items).toEqual([41]);

    rerender({ items: range(40) });
    expect(result.current).toMatchObject({ page: 2, pageCount: 2, from: 21, to: 40 });
    // The state follows the clamped page: going back lands on page 1, not on 2.
    act(() => result.current.setPage(result.current.page - 1));
    expect(result.current.page).toBe(1);
  });
});
