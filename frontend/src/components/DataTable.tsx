import Link from 'next/link';
import type { SalesItem, SalesQuery } from '../lib/api';
import { formatInr } from '../lib/formatInr';
import ClearFilters from './ClearFilters';

type SortBy = NonNullable<SalesQuery['sort_by']>;
type SortOrder = NonNullable<SalesQuery['sort_order']>;

type DataTableProps = {
  items: SalesItem[];
  sortBy?: SortBy | null;
  sortOrder?: SortOrder;
  searchParams?: Record<string, string | string[] | undefined>;
};

const columns: { key: SortBy; label: string }[] = [
  { key: 'date', label: 'Date' },
  { key: 'distributor', label: 'Distributor' },
  { key: 'sku', label: 'SKU' },
  { key: 'brand', label: 'Brand' },
  { key: 'channel', label: 'Channel' },
  { key: 'quantity', label: 'Quantity' },
  { key: 'net_value', label: 'Net Value (INR)' },
];

function buildSortHref(
  searchParams: Record<string, string | string[] | undefined>,
  sortBy: SortBy,
  currentSortBy: SortBy | null | undefined,
  currentSortOrder: SortOrder,
): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(searchParams)) {
    if (key === 'page' || key === 'sort_by' || key === 'sort_order') {
      continue;
    }

    if (typeof value === 'string') {
      params.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        params.append(key, item);
      }
    }
  }

  const nextSortOrder: SortOrder =
    currentSortBy === sortBy && currentSortOrder === 'asc' ? 'desc' : 'asc';

  params.set('sort_by', sortBy);
  params.set('sort_order', nextSortOrder);
  params.set('page', '1');

  return `/sales?${params.toString()}`;
}

export default function DataTable({
  items,
  sortBy,
  sortOrder = 'desc',
  searchParams = {},
}: DataTableProps) {
  return (
    <div className="table-container">
      <table>
        <thead>
          <tr>
            {columns.map((column) => {
              const isActive = sortBy === column.key;

              const ariaSort = isActive
                ? sortOrder === 'asc'
                  ? 'ascending'
                  : 'descending'
                : 'none';

              const href = buildSortHref(searchParams, column.key, sortBy, sortOrder);

              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={isActive ? 'is-sorted' : undefined}
                >
                  <Link
                    href={href}
                    title={`Sort by ${column.label}${
                      isActive && sortOrder === 'asc'
                        ? ', currently ascending'
                        : isActive && sortOrder === 'desc'
                          ? ', currently descending'
                          : ''
                    }`}
                    className={`table-sort-link${isActive ? ' is-active' : ''}`}
                  >
                    <span>{column.label}</span>
                    <svg
                      className="sort-indicator"
                      viewBox="0 0 16 16"
                      width="15"
                      height="15"
                      fill="none"
                      aria-hidden="true"
                    >
                      {isActive ? (
                        sortOrder === 'asc' ? (
                          <path d="M8 3v10M4.5 6.5 8 3l3.5 3.5" />
                        ) : (
                          <path d="M8 13V3m-3.5 6.5L8 13l3.5-3.5" />
                        )
                      ) : (
                        <path d="M5 6 8 3l3 3M5 10l3 3 3-3" />
                      )}
                    </svg>
                  </Link>
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody>
          {items.length > 0 ? (
            items.map((item) => (
              <tr key={item['Invoice No']}>
                <td>{item['Invoice Date']}</td>
                <td>{item['Distributor Name']}</td>
                <td>{item['SKU Code']}</td>
                <td>{item['Brand']}</td>
                <td>{item['Channel']}</td>
                <td>{item['Qty']}</td>
                <td>{formatInr(item['Net Value (INR)'])}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7}>
                <div className="empty-state">
                  <p>No sales match these filters</p>
                  <ClearFilters />
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
