import type { Metadata } from 'next';

import FilterBar from '../../components/FilterBar';
import { requirePermission } from '../../lib/auth';
import { getDashboardData, parseDashboardFilters } from '../../lib/dashboard';
import KpiGrid from '../../components/dashboard/KpiGrid';
import SalesCharts from '../../components/dashboard/SalesCharts';

export const metadata: Metadata = {
  title: 'Sales Dashboard | Emami Insights Analytics Hub',
  description:
    'Explore sales KPIs, monthly trends, regional performance, top SKUs and brand contribution.',
};

type DashboardPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  await requirePermission('view_dashboard');

  const resolvedSearchParams = await searchParams;
  const filters = parseDashboardFilters(resolvedSearchParams);
  const dashboard = await getDashboardData(filters);

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-widest text-indigo-600 uppercase">
            EMAMI SALES INTELLIGENCE
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Sales Dashboard
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Monitor sales performance, regional contribution and product trends across
            your selected filters.
          </p>
        </div>
      </section>

      <FilterBar regions={dashboard.regions} brands={dashboard.brandOptions} />

      {dashboard.filterNotice && (
        <div
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="status"
        >
          <span className="font-semibold">Filter adjusted</span>
          <p className="mt-0.5 text-amber-800">{dashboard.filterNotice}</p>
        </div>
      )}

      <section className="flex flex-col gap-6">
        <KpiGrid kpis={dashboard.kpis} />

        <SalesCharts
          monthlySales={dashboard.monthlySales}
          regionalSales={dashboard.regionalSales}
          topSkus={dashboard.topSkus}
          brandSales={dashboard.brandSales}
        />
      </section>
    </main>
  );
}
