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
    <section className="kpi-grid" aria-label="Sales key performance indicators">
      {KPI_METADATA.map((metadata) => {
        const currentValue = kpis[metadata.key];
        const previousValue = previousPeriod?.[metadata.key] ?? null;

        const comparison =
          previousValue === null
            ? null
            : getComparison(currentValue, previousValue, metadata);

        const isReturnRate = metadata.key === 'return_pct';

        return (
          <article className="kpi-card" key={metadata.key}>
            <div className="kpi-label-row">
              <p className="kpi-label">{metadata.label}</p>

              {isReturnRate && (
                <span className="kpi-tooltip-wrapper">
                  <button
                    type="button"
                    className="kpi-info-button"
                    aria-label="How is Return Rate calculated?"
                    aria-describedby="return-rate-tooltip"
                  >
                    i
                  </button>
                  <span
                    id="return-rate-tooltip"
                    className="kpi-tooltip-content"
                    role="tooltip"
                  >
                    <strong>Return Rate = (Returns Value / Gross Sales) × 100</strong>
                    <span>
                      <strong>Returns Value:</strong> Absolute total of Net Value (INR)
                      for return transactions.
                    </span>
                    <span>
                      <strong>Gross Sales:</strong> Total Net Value (INR) for non-return
                      transactions.
                    </span>
                    <span>
                      <strong>Zero denominator:</strong> If Gross Sales is zero, Return
                      Rate is 0%.
                    </span>
                  </span>
                </span>
              )}
            </div>

            <h2
              className="kpi-value"
              title={
                metadata.key === 'net_sales'
                  ? `₹${formatInr(currentValue)}`
                  : metadata.formatValue(currentValue)
              }
            >
              {metadata.formatValue(currentValue)}
            </h2>

            <p className="kpi-description">{metadata.description}</p>

            {comparison ? (
              <div
                className={`mt-3 flex flex-wrap items-center gap-2 text-sm ${
                  comparison.isUnchanged
                    ? 'text-gray-500'
                    : comparison.isPositive
                      ? 'text-green-600'
                      : 'text-red-600'
                }`}
              >
                <span className="font-semibold">
                  {comparison.isUnchanged ? '→' : comparison.difference > 0 ? '↑' : '↓'}{' '}
                  {comparison.formattedDifference}
                </span>

                {metadata.showPercentageChange &&
                  comparison.formattedPercentage !== null && (
                    <span>({comparison.formattedPercentage})</span>
                  )}

                <span className="text-gray-500">vs previous period</span>
              </div>
            ) : (
              <p className="mt-3 text-sm text-gray-500">No previous-period data</p>
            )}
          </article>
        );
      })}
    </section>
  );
}
