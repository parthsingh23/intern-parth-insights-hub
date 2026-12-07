import { getSales, getRegions, getBrands, type SalesQuery } from '../../lib/api';

import DataTable from '../../components/DataTable';
import FilterBar from '../../components/FilterBar';
import ClearFilters from '../../components/ClearFilters';
import Pagination from '../../components/Pagination';
import { isValidSalesDate } from '../../lib/date-utils';
import { requirePermission } from '../../lib/auth';

function isRegion(value: unknown): value is NonNullable<SalesQuery['region']> {
  return ['North', 'South', 'East', 'West'].includes(value as string);
}

function isChannel(value: unknown): value is NonNullable<SalesQuery['channel']> {
  return ['General Trade', 'Chemist', 'Modern Trade'].includes(value as string);
}

function isSortBy(value: unknown): value is NonNullable<SalesQuery['sort_by']> {
  return [
    'date',
    'distributor',
    'sku',
    'brand',
    'channel',
    'quantity',
    'net_value',
  ].includes(value as string);
}

function isSortOrder(value: unknown): value is NonNullable<SalesQuery['sort_order']> {
  return value === 'asc' || value === 'desc';
}

type SalesPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SalesPage({ searchParams }: SalesPageProps) {
  await requirePermission('view_sales');

  const params = await searchParams;
  const requestedPage = Number(params.page);

  const query: SalesQuery = {
    region: isRegion(params.region) ? params.region : undefined,
    brand: typeof params.brand === 'string' ? params.brand : undefined,
    channel: isChannel(params.channel) ? params.channel : undefined,
    date_from: typeof params.date_from === 'string' ? params.date_from : undefined,
    date_to: typeof params.date_to === 'string' ? params.date_to : undefined,
    is_return:
      params.is_return === 'true'
        ? true
        : params.is_return === 'false'
          ? false
          : undefined,
    sort_by: isSortBy(params.sort_by) ? params.sort_by : undefined,
    sort_order: isSortOrder(params.sort_order) ? params.sort_order : 'desc',
    page: Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1,
    page_size: 50,
  };

  const hasInvalidDate =
    (query.date_from != null && !isValidSalesDate(query.date_from)) ||
    (query.date_to != null && !isValidSalesDate(query.date_to));

  const isInvalidDateRange =
    query.date_from != null && query.date_to != null && query.date_from > query.date_to;

  const [regions, brands] = await Promise.all([getRegions(), getBrands()]);

  if (hasInvalidDate || isInvalidDateRange) {
    return (
      <main>
        <FilterBar regions={regions} brands={brands} />

        <section className="empty-state" role="alert">
          <h2>Invalid date filter</h2>
          <p>
            Dates must be between 2025-04-01 and 2026-09-28. The end date cannot be
            earlier than the start date. Please correct your date filters.
          </p>
          <ClearFilters />
        </section>
      </main>
    );
  }

  const invalidRegion = query.region != null && !regions.includes(query.region);

  const invalidBrand = query.brand != null && !brands.includes(query.brand);

  const safeQuery: SalesQuery = {
    ...query,
    region: invalidRegion ? undefined : query.region,
    brand: invalidBrand ? undefined : query.brand,
  };

  const { total, items } = await getSales(safeQuery);

  return (
    <main>
      <FilterBar regions={regions} brands={brands} />

      {(invalidRegion || invalidBrand) && (
        <section className="dashboard-filter-notice" role="status" aria-live="polite">
          <strong className="dashboard-filter-notice-title">
            Some filters were not applied
          </strong>

          <p>
            {invalidRegion && invalidBrand
              ? 'The selected region and brand are outside your assigned access scope or are invalid.'
              : invalidRegion
                ? 'The selected region is outside your assigned access scope or is invalid.'
                : 'The selected brand is outside your assigned access scope or is invalid.'}{' '}
            Showing data available to your account instead.
          </p>
        </section>
      )}

      <h1>{total.toLocaleString('en-IN')} rows</h1>

      <DataTable
        items={items}
        sortBy={query.sort_by}
        sortOrder={query.sort_order ?? 'desc'}
        searchParams={params}
      />

      <Pagination
        currentPage={query.page ?? 1}
        total={total}
        pageSize={query.page_size ?? 50}
      />
    </main>
  );
}
