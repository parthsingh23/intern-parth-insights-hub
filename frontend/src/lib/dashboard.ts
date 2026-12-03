import {
  getKpis,
  getSalesSummary,
  type KpisQuery,
  type KpisResponse,
  type SalesSummaryQuery,
  type SalesSummaryResponse,
} from './api';

import { getPreviousDateRange } from './date-utils';

export const REGION_OPTIONS = ['North', 'South', 'East', 'West'];

export type DashboardFilters = {
  region?: string;
  brand?: string;
  channel?: string;
  date_from?: string;
  date_to?: string;
  is_return?: string;
};

export type DashboardData = {
  kpis: KpisResponse;
  monthlySales: SalesSummaryResponse;
  regionalSales: SalesSummaryResponse;
  topSkus: SalesSummaryResponse;
  brandSales: SalesSummaryResponse;
  brandOptions: string[];
};

const CHANNEL_OPTIONS = ['General Trade', 'Chemist', 'Modern Trade'];

export function parseDashboardFilters(
  searchParams: Record<string, string | string[] | undefined>,
): DashboardFilters {
  const getValue = (key: string): string | undefined => {
    const value = searchParams[key];
    return typeof value === 'string' ? value : undefined;
  };

  const filters: DashboardFilters = {
    region: getValue('region'),
    brand: getValue('brand'),
    channel: getValue('channel'),
    date_from: getValue('date_from'),
    date_to: getValue('date_to'),
    is_return: getValue('is_return'),
  };

  if (!REGION_OPTIONS.includes(filters.region ?? '')) {
    delete filters.region;
  }

  if (!CHANNEL_OPTIONS.includes(filters.channel ?? '')) {
    delete filters.channel;
  }

  if (filters.is_return !== 'true' && filters.is_return !== 'false') {
    delete filters.is_return;
  }

  return filters;
}

function toApiFilters(
  filters: DashboardFilters,
): Omit<KpisQuery, 'compare_date_from' | 'compare_date_to'> {
  return {
    region: filters.region as KpisQuery['region'],
    brand: filters.brand,
    channel: filters.channel as KpisQuery['channel'],
    date_from: filters.date_from,
    date_to: filters.date_to,
    is_return:
      filters.is_return === undefined ? undefined : filters.is_return === 'true',
  };
}

function toKpiFilters(filters: DashboardFilters): KpisQuery {
  const previousPeriod = getPreviousDateRange(filters.date_from, filters.date_to);

  return {
    ...toApiFilters(filters),
    compare_date_from: previousPeriod?.dateFrom,
    compare_date_to: previousPeriod?.dateTo,
  };
}

function toSummaryFilters(
  filters: DashboardFilters,
  groupBy: NonNullable<SalesSummaryQuery['group_by']>,
  limit?: number,
): SalesSummaryQuery {
  return {
    ...toApiFilters(filters),
    group_by: groupBy,
    order: 'desc',
    limit,
  };
}

export async function getDashboardData(
  filters: DashboardFilters,
): Promise<DashboardData> {
  const kpiQuery = toKpiFilters(filters);

  const brandOptionFilters = { ...filters };
  delete brandOptionFilters.brand;

  const [kpis, monthlySales, regionalSales, topSkus, brandSales] = await Promise.all([
    getKpis(kpiQuery),
    getSalesSummary(toSummaryFilters(filters, 'month')),
    getSalesSummary(toSummaryFilters(filters, 'region')),
    getSalesSummary(toSummaryFilters(filters, 'sku', 10)),
    getSalesSummary(toSummaryFilters(brandOptionFilters, 'brand')),
  ]);

  const brandOptions = Array.from(
    new Set((brandSales.groups ?? []).map((item) => item.group)),
  ).sort((a, b) => a.localeCompare(b));

  return {
    kpis,
    monthlySales,
    regionalSales,
    topSkus,
    brandSales,
    brandOptions,
  };
}
