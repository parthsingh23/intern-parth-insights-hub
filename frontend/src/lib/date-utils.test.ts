import { describe, expect, it } from 'vitest';

import { isValidSalesDate, MIN_SALES_DATE, MAX_SALES_DATE } from './date-utils';

describe('Sales date constants', () => {
  it('should define the correct dataset boundaries', () => {
    expect(MIN_SALES_DATE).toBe('2025-04-01');
    expect(MAX_SALES_DATE).toBe('2026-09-28');
  });
});

describe('isValidSalesDate', () => {
  it('accepts the minimum supported date', () => {
    expect(isValidSalesDate('2025-04-01')).toBe(true);
  });

  it('accepts the maximum supported date', () => {
    expect(isValidSalesDate('2026-09-28')).toBe(true);
  });

  it('accepts valid dates within the dataset range', () => {
    expect(isValidSalesDate('2025-08-15')).toBe(true);
    expect(isValidSalesDate('2026-03-10')).toBe(true);
  });

  it('rejects dates before the dataset range', () => {
    expect(isValidSalesDate('2025-03-31')).toBe(false);
    expect(isValidSalesDate('2024-12-31')).toBe(false);
  });

  it('rejects impossible calendar dates', () => {
    expect(isValidSalesDate('2025-02-30')).toBe(false);
    expect(isValidSalesDate('2025-04-31')).toBe(false);
    expect(isValidSalesDate('2025-13-01')).toBe(false);
  });

  it('rejects malformed date strings', () => {
    expect(isValidSalesDate('01-04-2025')).toBe(false);
    expect(isValidSalesDate('2025/04/01')).toBe(false);
    expect(isValidSalesDate('2025-4-1')).toBe(false);
    expect(isValidSalesDate('')).toBe(false);
  });

  it('rejects excessively large years', () => {
    expect(isValidSalesDate('30999-01-01')).toBe(false);
    expect(isValidSalesDate('275760-01-01')).toBe(false);
  });

  it('rejects non-date values', () => {
    expect(isValidSalesDate('hello')).toBe(false);
    expect(isValidSalesDate('null')).toBe(false);
  });

  it('accepts inclusive filter boundaries after the last transaction', () => {
    expect(isValidSalesDate('2026-09-29')).toBe(true);
    expect(isValidSalesDate('2026-09-30')).toBe(true);
  });

  it('rejects dates after the maximum filter boundary', () => {
    expect(isValidSalesDate('2026-10-01')).toBe(false);
    expect(isValidSalesDate('2027-01-01')).toBe(false);
  });
});
