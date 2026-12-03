import type { Metadata } from 'next';

import FilterBar from '../../components/FilterBar';
import {
  getDashboardData,
  parseDashboardFilters,
  REGION_OPTIONS,
} from '../../lib/dashboard';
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
  const resolvedSearchParams = await searchParams;

  const filters = parseDashboardFilters(resolvedSearchParams);

  const dashboard = await getDashboardData(filters);

  return (
    <main className="dashboard-page">
      <section className="dashboard-heading">
        <div>
          <p className="page-eyebrow">EMAMI SALES INTELLIGENCE</p>
          <h1>Sales Dashboard</h1>
          <p>
            Monitor sales performance, regional contribution and product trends across
            your selected filters.
          </p>
        </div>
      </section>

      <FilterBar regions={REGION_OPTIONS} brands={dashboard.brandOptions} />

      <section className="dashboard-content">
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
