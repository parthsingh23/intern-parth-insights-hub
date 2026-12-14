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
    <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase">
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
                  className={`border-b border-slate-200 px-4 py-3 whitespace-nowrap ${
                    isActive ? 'bg-indigo-50/70 text-indigo-700' : ''
                  }`}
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
                    className={`inline-flex items-center gap-1.5 no-underline transition ${
                      isActive
                        ? 'font-bold text-indigo-700'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{column.label}</span>
                    <svg
                      className="shrink-0 stroke-current"
                      viewBox="0 0 16 16"
                      width="15"
                      height="15"
                      fill="none"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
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

        <tbody className="divide-y divide-slate-100">
          {items.length > 0 ? (
            items.map((item) => (
              <tr key={item['Invoice No']} className="transition hover:bg-slate-50/80">
                <td className="px-4 py-3 whitespace-nowrap text-slate-700 tabular-nums">
                  {item['Invoice Date']}
                </td>
                <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-900">
                  {item['Distributor Name']}
                </td>
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-600">
                  {item['SKU Code']}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                  {item['Brand']}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {item['Channel']}
                  </span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-700 tabular-nums">
                  {item['Qty']}
                </td>
                <td className="px-4 py-3 font-medium whitespace-nowrap text-slate-900 tabular-nums">
                  {formatInr(item['Net Value (INR)'])}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7} className="px-4 py-10">
                <div className="flex flex-col items-center justify-center gap-3 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    No sales match these filters
                  </p>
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
