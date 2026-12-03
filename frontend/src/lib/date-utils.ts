export const MIN_SALES_DATE = '2025-04-01';
export const MAX_SALES_DATE = '2026-09-28';

export const MAX_FILTER_DATE = '2026-09-30';

export const DATE_PRESETS = {
  last_3_months: {
    label: 'Last 3 Months',
    dateFrom: '2026-07-01',
    dateTo: '2026-09-30',
  },
  fy_2025_26: {
    label: 'FY 2025-26',
    dateFrom: '2025-04-01',
    dateTo: '2026-03-31',
  },
} as const;

export type DatePreset = keyof typeof DATE_PRESETS;

export type DateRange = {
  dateFrom: string;
  dateTo: string;
};

export function isValidSalesDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  if (value < MIN_SALES_DATE || value > MAX_FILTER_DATE) {
    return false;
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === value
  );
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getPreviousDateRange(
  dateFrom?: string,
  dateTo?: string,
): DateRange | null {
  if (!dateFrom || !dateTo) {
    return null;
  }

  if (
    dateFrom === DATE_PRESETS.last_3_months.dateFrom &&
    dateTo === DATE_PRESETS.last_3_months.dateTo
  ) {
    return {
      dateFrom: '2026-04-01',
      dateTo: '2026-06-30',
    };
  }

  if (
    dateFrom === DATE_PRESETS.fy_2025_26.dateFrom &&
    dateTo === DATE_PRESETS.fy_2025_26.dateTo
  ) {
    return {
      dateFrom: '2024-04-01',
      dateTo: '2025-03-31',
    };
  }

  const start = new Date(`${dateFrom}T00:00:00.000Z`);
  const end = new Date(`${dateTo}T00:00:00.000Z`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return null;
  }

  const duration = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;

  const previousEnd = new Date(start);
  previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);

  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(previousStart.getUTCDate() - duration + 1);

  return {
    dateFrom: formatDate(previousStart),
    dateTo: formatDate(previousEnd),
  };
}

export function getSelectedDatePreset(
  dateFrom: string,
  dateTo: string,
): DatePreset | '' {
  for (const [key, preset] of Object.entries(DATE_PRESETS)) {
    if (preset.dateFrom === dateFrom && preset.dateTo === dateTo) {
      return key as DatePreset;
    }
  }

  return '';
}
