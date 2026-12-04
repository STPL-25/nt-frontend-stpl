import { describe, it, expect } from 'vitest';
import { amountInWords } from '@/utils/amountInWords';

// The Total amount in words printed under the PO totals (Indian style - lakh / crore).

describe('amountInWords', () => {
  it('spells the total of the design sample exactly as drawn in the approved design', () => {
    expect(amountInWords(224500.64)).toBe('Indian Rupees Two Lakh Twenty-Four Thousand Five Hundred and Sixty-Four Paise Only');
  });

  it.each([
    [0, 'Indian Rupees Zero Only'],
    [1, 'Indian Rupees One Only'],
    [19, 'Indian Rupees Nineteen Only'],
    [20, 'Indian Rupees Twenty Only'],
    [21, 'Indian Rupees Twenty-One Only'],
    [100, 'Indian Rupees One Hundred Only'],
    [101, 'Indian Rupees One Hundred One Only'],
    [999, 'Indian Rupees Nine Hundred Ninety-Nine Only'],
    [1000, 'Indian Rupees One Thousand Only'],
    [1500, 'Indian Rupees One Thousand Five Hundred Only'],
    [99999, 'Indian Rupees Ninety-Nine Thousand Nine Hundred Ninety-Nine Only'],
    [100000, 'Indian Rupees One Lakh Only'],
    [210000, 'Indian Rupees Two Lakh Ten Thousand Only'],
    [10000000, 'Indian Rupees One Crore Only'],
    [12345678, 'Indian Rupees One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight Only'],
  ])('uses Indian grouping for %s', (amount, words) => {
    expect(amountInWords(amount)).toBe(words);
  });

  it('spells a crore count of 100 or more (not "billion")', () => {
    expect(amountInWords(1_500_000_000)).toBe('Indian Rupees One Hundred Fifty Crore Only');
    expect(amountInWords(25_00_00_000)).toBe('Indian Rupees Twenty-Five Crore Only');
  });

  it('adds paise, and leaves them out when there are none', () => {
    expect(amountInWords(19.99)).toBe('Indian Rupees Nineteen and Ninety-Nine Paise Only');
    expect(amountInWords(0.05)).toBe('Indian Rupees Zero and Five Paise Only');
    expect(amountInWords(7350.5)).toBe('Indian Rupees Seven Thousand Three Hundred Fifty and Fifty Paise Only');
    expect(amountInWords(7350)).not.toContain('Paise');
  });

  it('rounds to paise first, so the words match the printed figure', () => {
    expect(amountInWords(0.999)).toBe('Indian Rupees One Only');
    expect(amountInWords(2.675)).toBe(amountInWords(2.68));
    // typical float noise from adding GST to line totals
    expect(amountInWords(0.1 + 0.2)).toBe('Indian Rupees Zero and Thirty Paise Only');
  });

  it('handles a negative amount and a value that is not a number', () => {
    expect(amountInWords(-1500)).toBe('Minus Indian Rupees One Thousand Five Hundred Only');
    expect(amountInWords(-0.001)).toBe('Indian Rupees Zero Only');
    expect(amountInWords(Number.NaN)).toBe('');
    expect(amountInWords(Number.POSITIVE_INFINITY)).toBe('');
  });
});
