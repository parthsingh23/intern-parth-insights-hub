import type { KpisResponse } from '../../lib/api';
import { formatCompactInr, formatInr } from '../../lib/formatInr';

type KpiGridProps = {
  kpis: KpisResponse;
};

type KpiKey = 'net_sales' | 'quantity' | 'return_pct' | 'active_distributors';

type KpiMetadata = {
  key: KpiKey;
  label: string;
  description: string;
  formatValue: (value: number) => string;
  formatDelta: (value: number) => string;
  higherIsBetter: boolean;
  showPercentageChange: boolean;
};

const formatInteger = (value: number) => new Intl.NumberFormat('en-IN').format(value);

const KPI_METADATA: KpiMetadata[] = [
  {
    key: 'net_sales',
    label: 'Net Sales',
    description: 'Total sales after returns',
    formatValue: formatCompactInr,
    formatDelta: (value) => `₹${formatInr(value)}`,
    higherIsBetter: true,
    showPercentageChange: true,
  },
  {
    key: 'quantity',
    label: 'Quantity Sold',
    description: 'Total units sold',
    formatValue: formatInteger,
    formatDelta: formatInteger,
    higherIsBetter: true,
    showPercentageChange: true,
  },
  {
    key: 'return_pct',
    label: 'Return Rate',
    description: 'Returns as a percentage of gross sales',
    formatValue: (value) => `${value.toFixed(2)}%`,
    formatDelta: (value) => `${value.toFixed(2)} pp`,
    higherIsBetter: false,
    showPercentageChange: false,
  },
  {
    key: 'active_distributors',
    label: 'Active Distributors',
    description: 'Unique distributors in the selected period',
    formatValue: formatInteger,
    formatDelta: formatInteger,
    higherIsBetter: true,
    showPercentageChange: true,
  },
];

function getComparison(
  currentValue: number,
  previousValue: number,
  metadata: KpiMetadata,
) {
  const difference = currentValue - previousValue;
  const isUnchanged = difference === 0;
  const isPositive = metadata.higherIsBetter ? difference > 0 : difference < 0;

  const percentageChange =
    previousValue !== 0 ? (difference / previousValue) * 100 : null;

  return {
    difference,
    isUnchanged,
    isPositive,
    percentageChange,
    formattedDifference: metadata.formatDelta(Math.abs(difference)),
    formattedPercentage:
      percentageChange === null ? null : `${Math.abs(percentageChange).toFixed(1)}%`,
  };
}

export default function KpiGrid({ kpis }: KpiGridProps) {
  const previousPeriod = kpis.previous_period;

  return (
    <section
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      aria-label="Sales key performance indicators"
    >
      {KPI_METADATA.map((metadata) => {
        const currentValue = kpis[metadata.key];
        const previousValue = previousPeriod?.[metadata.key] ?? null;

        const comparison =
          previousValue === null
            ? null
            : getComparison(currentValue, previousValue, metadata);

        const isReturnRate = metadata.key === 'return_pct';

        return (
          <article
            className="flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 transition hover:border-[var(--sage-deep)]"
            key={metadata.key}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-[0.1em] text-[var(--text-secondary)] uppercase">
                  {metadata.label}
                </p>

                {isReturnRate && (
                  <span className="kpi-tooltip-wrapper group relative inline-flex items-center">
                    <button
                      type="button"
                      className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[11px] font-bold text-[var(--text-secondary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                      aria-label="How is Return Rate calculated?"
                      aria-describedby="return-rate-tooltip"
                    >
                      i
                    </button>
                    <span
                      id="return-rate-tooltip"
                      className="kpi-tooltip-content pointer-events-none absolute top-full right-0 z-30 mt-2 hidden w-72 flex-col gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--foreground)] p-3.5 text-xs leading-relaxed text-[#f4f0e7] shadow-lg group-focus-within:flex group-hover:flex"
                      role="tooltip"
                    >
                      <strong className="text-white">
                        Return Rate = (Returns Value / Gross Sales) × 100
                      </strong>
                      <span>
                        <strong className="text-[#ebe6da]">Returns Value:</strong>{' '}
                        Absolute total of Net Value (INR) for return transactions.
                      </span>
                      <span>
                        <strong className="text-[#ebe6da]">Gross Sales:</strong> Total
                        Net Value (INR) for non-return transactions.
                      </span>
                      <span>
                        <strong className="text-[#ebe6da]">Zero denominator:</strong> If
                        Gross Sales is zero, Return Rate is 0%.
                      </span>
                    </span>
                  </span>
                )}
              </div>

              <h2
                className="mt-3 text-2xl font-bold tracking-tight text-[var(--primary)] tabular-nums sm:text-3xl"
                title={
                  metadata.key === 'net_sales'
                    ? `₹${formatInr(currentValue)}`
                    : metadata.formatValue(currentValue)
                }
              >
                {metadata.formatValue(currentValue)}
              </h2>

              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {metadata.description}
              </p>
            </div>

            {comparison ? (
              <div
                className={`mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-3 text-xs ${
                  comparison.isUnchanged
                    ? 'text-[var(--text-secondary)]'
                    : comparison.isPositive
                      ? 'text-green-600'
                      : 'text-[var(--negative)]'
                }`}
              >
                <span className="font-semibold tabular-nums">
                  {comparison.isUnchanged ? '→' : comparison.difference > 0 ? '↑' : '↓'}{' '}
                  {comparison.formattedDifference}
                </span>

                {metadata.showPercentageChange &&
                  comparison.formattedPercentage !== null && (
                    <span className="font-medium tabular-nums">
                      ({comparison.formattedPercentage})
                    </span>
                  )}

                <span className="text-[var(--text-secondary)]">vs previous period</span>
              </div>
            ) : (
              <p className="mt-4 border-t border-[var(--border)] pt-3 text-xs text-[var(--text-secondary)]">
                No previous-period data
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}
