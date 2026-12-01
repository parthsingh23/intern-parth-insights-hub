export const MIN_SALES_DATE = '2025-04-01';
export const MAX_SALES_DATE = '2026-09-28';

export function isValidSalesDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  if (value < MIN_SALES_DATE || value > MAX_SALES_DATE) {
    return false;
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === value
  );
}
