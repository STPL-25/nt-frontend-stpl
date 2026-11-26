import { describe, it, expect } from 'vitest';
import { filterSearchOptions, SEARCH_SELECT_MAX_VISIBLE } from '@/CustomComponent/InputComponents/searchSelectFilter';

const opt = (value: number, label: string) => ({ value, label });

describe('filterSearchOptions', () => {
  const products = [
    opt(1, 'Steel Pipe 2in'),
    opt(2, 'Pipe, Steel 4in'),
    opt(3, 'Pipe Wrench'),
    opt(4, 'A4 Paper'),
    opt(5, 'Spare Pipe Clamp'),
  ];

  it('empty query returns the options in their original order', () => {
    const r = filterSearchOptions(products, '');
    expect(r.items.map((o) => o.value)).toEqual([1, 2, 3, 4, 5]);
    expect(r.total).toBe(5);
  });

  it('whitespace-only query behaves like empty', () => {
    expect(filterSearchOptions(products, '   ').total).toBe(5);
  });

  it('matches case-insensitively and every typed word must match, in any order', () => {
    const r = filterSearchOptions(products, 'STEEL pipe');
    expect(r.items.map((o) => o.value).sort()).toEqual([1, 2]);
  });

  it('ranks label-prefix matches first, then word-start, then anywhere', () => {
    const r = filterSearchOptions(products, 'pipe');
    // "Pipe, Steel 4in" and "Pipe Wrench" start with it; "Steel Pipe 2in" / "Spare Pipe Clamp" only have it as a later word
    expect(r.items.map((o) => o.value)).toEqual([2, 3, 1, 5]);
  });

  it('returns nothing when no option matches', () => {
    expect(filterSearchOptions(products, 'zzz')).toEqual({ items: [], total: 0 });
  });

  it('caps rendered items but still reports the real total', () => {
    const many = Array.from({ length: 5000 }, (_, i) => opt(i, `Item ${i}`));
    const r = filterSearchOptions(many, 'item');
    expect(r.items).toHaveLength(SEARCH_SELECT_MAX_VISIBLE);
    expect(r.total).toBe(5000);
    const none = filterSearchOptions(many, '');
    expect(none.items).toHaveLength(SEARCH_SELECT_MAX_VISIBLE);
    expect(none.total).toBe(5000);
  });

  it('typing narrows a huge list down to the right option', () => {
    const many = Array.from({ length: 5000 }, (_, i) => opt(i, `Item ${i}`));
    const r = filterSearchOptions(many, 'item 4999');
    expect(r.items.map((o) => o.value)).toEqual([4999]);
  });

  it('handles 5000 options quickly', () => {
    const many = Array.from({ length: 5000 }, (_, i) => opt(i, `Product number ${i} bolt`));
    const t = performance.now();
    filterSearchOptions(many, 'prod 12 bolt');
    expect(performance.now() - t).toBeLessThan(100);
  });

  it('tolerates null/undefined labels', () => {
    const r = filterSearchOptions([{ value: 1, label: undefined as any }, opt(2, 'Bolt')], 'bolt');
    expect(r.items.map((o) => o.value)).toEqual([2]);
  });
});
