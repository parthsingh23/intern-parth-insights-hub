import type { KpisResponse } from '../../lib/api';
import { formatCompactInr, formatInr } from '../../lib/formatInr';

type KpiGridProps = {
  kpis: KpisResponse;
};

function formatInteger(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(value);
}

const KPI_METADATA = [
  {
    key: 'net_sales',
    label: 'Net Sales',
    description: 'Total sales after returns',
  },
  {
    key: 'quantity',
    label: 'Quantity Sold',
    description: 'Total units sold',
  },
  {
    key: 'return_pct',
    label: 'Return Rate',
    description: 'Returns as a percentage of gross sales',
  },
  {
    key: 'active_distributors',
    label: 'Active Distributors',
    description: 'Distributors with recorded sales',
  },
] as const;

export default function KpiGrid({ kpis }: KpiGridProps) {
  const values = {
    net_sales: {
      display: formatCompactInr(kpis.net_sales),
      exact: `₹${formatInr(kpis.net_sales)}`,
    },
    quantity: {
      display: formatInteger(kpis.quantity),
      exact: formatInteger(kpis.quantity),
    },
    return_pct: {
      display: `${kpis.return_pct.toFixed(2)}%`,
      exact: `${kpis.return_pct.toFixed(2)}%`,
    },
    active_distributors: {
      display: formatInteger(kpis.active_distributors),
      exact: formatInteger(kpis.active_distributors),
    },
  };

  return (
    <section className="kpi-grid" aria-label="Sales key performance indicators">
      {KPI_METADATA.map((item) => {
        const value = values[item.key];

        return (
          <article className="kpi-card" key={item.key}>
            <p className="kpi-label">{item.label}</p>

            <p className="kpi-value" title={value.exact}>
              {value.display}
            </p>

            <p className="kpi-description">{item.description}</p>
          </article>
        );
      })}
    </section>
  );
}
