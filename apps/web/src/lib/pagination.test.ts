import { describe, expect, it } from 'vitest';
import { HISTORY_PAGE_SIZE, paginate } from './pagination';

const range = (length: number) => Array.from({ length }, (_, index) => index + 1);

describe('paginate', () => {
  it('pages of 20 by default', () => {
    expect(HISTORY_PAGE_SIZE).toBe(20);
    expect(paginate(range(45), 1).items).toEqual(range(20));
  });

  it('slices the requested page in order', () => {
    expect(paginate(range(45), 2)).toEqual({
      items: range(40).slice(20),
      page: 2,
      pageCount: 3,
      from: 21,
      to: 40,
      total: 45,
    });
  });

  it('clamps a page past the end to the last page', () => {
    expect(paginate(range(45), 9)).toEqual({
      items: [41, 42, 43, 44, 45],
      page: 3,
      pageCount: 3,
      from: 41,
      to: 45,
      total: 45,
    });
  });

  it('clamps a page before the start to the first page', () => {
    expect(paginate(range(45), 0)).toMatchObject({ page: 1, from: 1, to: 20 });
  });

  it('returns one empty page for an empty list', () => {
    expect(paginate([], 3)).toEqual({ items: [], page: 1, pageCount: 1, from: 0, to: 0, total: 0 });
  });

  it('concatenating every page gives the original list', () => {
    const items = range(3000);
    const { pageCount } = paginate(items, 1);
    expect(pageCount).toBe(150);
    const pages = Array.from({ length: pageCount }, (_, index) => paginate(items, index + 1).items);
    expect(pages.flat()).toEqual(items);
    expect(pages.every((page) => page.length === 20)).toBe(true);
  });
});
