import {
  getKpis,
  getSalesSummary,
  getRegions,
  getBrands,
  type KpisQuery,
  type KpisResponse,
  type SalesSummaryQuery,
  type SalesSummaryResponse,
} from './api';

import { getPreviousDateRange } from './date-utils';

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
  regions: string[];
  brandOptions: string[];
  filterNotice: string | null;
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
  const [regions, availableBrands] = await Promise.all([getRegions(), getBrands()]);

  const safeFilters = { ...filters };
  const invalidFilters: string[] = [];

  if (safeFilters.region && !regions.includes(safeFilters.region)) {
    invalidFilters.push('region');
    delete safeFilters.region;
  }

  if (safeFilters.brand && !availableBrands.includes(safeFilters.brand)) {
    invalidFilters.push('brand');
    delete safeFilters.brand;
  }

  const [kpis, monthlySales, regionalSales, topSkus, brandSales] = await Promise.all([
    getKpis(toKpiFilters(safeFilters)),
    getSalesSummary(toSummaryFilters(safeFilters, 'month')),
    getSalesSummary(toSummaryFilters(safeFilters, 'region')),
    getSalesSummary(toSummaryFilters(safeFilters, 'sku', 10)),
    getSalesSummary(
      toSummaryFilters(
        {
          ...safeFilters,
          brand: undefined,
        },
        'brand',
      ),
    ),
  ]);

  const filterNotice =
    invalidFilters.length > 0
      ? `The selected ${invalidFilters.join(' and ')} filter is outside your access scope or is no longer available. Showing data for your permitted access.`
      : null;

  return {
    kpis,
    monthlySales,
    regionalSales,
    topSkus,
    brandSales,
    regions,
    brandOptions: availableBrands,
    filterNotice,
  };
}
