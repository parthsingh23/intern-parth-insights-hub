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
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
            Emami Sales Intelligence
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold tracking-tight text-[var(--primary)] sm:text-4xl">
            Sales Dashboard
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Monitor sales performance, regional contribution and product trends across
            your selected filters.
          </p>
        </div>
      </section>

      <FilterBar regions={dashboard.regions} brands={dashboard.brandOptions} />

      {dashboard.filterNotice && (
        <div
          className="rounded-md border border-[#e3d2ab] bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]"
          role="status"
        >
          <span className="font-semibold">Filter adjusted</span>
          <p className="mt-0.5 text-[var(--foreground)]">{dashboard.filterNotice}</p>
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
