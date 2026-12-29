'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { SalesSummaryResponse } from '../../lib/api';
import { formatCompactInr, formatInr } from '../../lib/formatInr';
import ChartCard from './ChartCard';
import ChartTable from './ChartTable';

type SalesChartsProps = {
  monthlySales: SalesSummaryResponse;
  regionalSales: SalesSummaryResponse;
  topSkus: SalesSummaryResponse;
  brandSales: SalesSummaryResponse;
};

type SummaryGroup = NonNullable<SalesSummaryResponse['groups']>[number];

type ChartPanelProps = {
  title: string;
  description: string;
  headers: string[];
  rows: (string | number)[][];
  children: (width: number) => React.ReactNode;
};

const CHART_COLORS = [
  '#183d35',
  '#c87553',
  '#c5a15d',
  '#4f6b5d',
  '#2f5d62',
  '#8e5a47',
  '#6b7f6e',
  '#9c7d3c',
];

const TOOLTIP_STYLE = {
  borderRadius: '6px',
  borderColor: '#dedccf',
  backgroundColor: '#ffffff',
  color: '#202a25',
  boxShadow: '0 4px 12px rgba(32, 42, 37, 0.08)',
  fontSize: '12px',
};

function formatAxisValue(value: number): string {
  return formatCompactInr(value);
}

function formatTooltipValue(value: number): string {
  return `₹${formatInr(value)}`;
}

function ChartPanel({ title, description, headers, rows, children }: ChartPanelProps) {
  const [showTable, setShowTable] = useState(false);
  const [chartWidth, setChartWidth] = useState(0);

  const chartContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showTable) {
      return;
    }

    const container = chartContainerRef.current;

    if (!container) {
      return;
    }

    setChartWidth(0);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];

      if (entry) {
        const width = Math.floor(entry.contentRect.width);

        setChartWidth((currentWidth) =>
          currentWidth === width ? currentWidth : width,
        );
      }
    });

    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, [showTable]);

  return (
    <ChartCard title={title} description={description}>
      <div className="mb-3 flex justify-end">
        <button
          type="button"
          className="cursor-pointer rounded-md border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]"
          aria-pressed={showTable}
          onClick={() => setShowTable((current) => !current)}
        >
          {showTable ? 'View chart' : 'View as table'}
        </button>
      </div>

      {rows.length === 0 ? (
        <div
          className="flex min-h-65 items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]"
          role="status"
        >
          No data available for the selected filters.
        </div>
      ) : showTable ? (
        <ChartTable headers={headers} rows={rows} />
      ) : (
        <div className="min-h-70 w-full" ref={chartContainerRef}>
          {chartWidth > 0 ? children(chartWidth) : null}
        </div>
      )}
    </ChartCard>
  );
}

function getRows(groups: SummaryGroup[]) {
  return groups.map((item) => ({
    name: item.display_name ?? item.group,
    code: item.group,
    netSales: item.net_value,
    quantity: item.quantity,
    rowCount: item.row_count,
  }));
}

function formatMonthLabel(value: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);

  if (!match) {
    return value;
  }

  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1);

  return date.toLocaleDateString('en-IN', {
    month: 'short',
    year: '2-digit',
  });
}

function sortMonthlyData(groups: SummaryGroup[]) {
  return getRows(groups).sort((a, b) => a.name.localeCompare(b.name));
}

export default function SalesCharts({
  monthlySales,
  regionalSales,
  topSkus,
  brandSales,
}: SalesChartsProps) {
  const monthlyData = sortMonthlyData(monthlySales.groups ?? []);
  const regionalData = getRows(regionalSales.groups ?? []);
  const skuData = getRows(topSkus.groups ?? []);
  const brandData = getRows(brandSales.groups ?? []);

  return (
    <section
      className="grid grid-cols-1 gap-5 lg:grid-cols-2"
      aria-label="Sales analytics charts"
    >
      {/* Monthly net sales trend */}
      <ChartPanel
        title="How has net sales changed over time?"
        description="Monthly net sales trend"
        headers={['Month', 'Net Sales']}
        rows={monthlyData.map((item) => [
          formatMonthLabel(item.name),
          formatTooltipValue(item.netSales),
        ])}
      >
        {(width) => (
          <LineChart width={width} height={280} data={monthlyData}>
            <CartesianGrid stroke="#dedccf" strokeDasharray="3 3" />
            <XAxis
              dataKey="name"
              tickFormatter={formatMonthLabel}
              minTickGap={24}
              tick={{ fill: '#525c55', fontSize: 12 }}
            />
            <YAxis
              tickFormatter={formatAxisValue}
              width={95}
              tick={{ fill: '#525c55', fontSize: 12 }}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => formatTooltipValue(Number(value))}
              labelFormatter={(label) => formatMonthLabel(String(label))}
            />
            <Line
              type="monotone"
              dataKey="netSales"
              name="Net Sales"
              stroke="#183d35"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 5, fill: '#c87553' }}
            />
          </LineChart>
        )}
      </ChartPanel>

      {/* Regional net sales */}
      <ChartPanel
        title="Which regions contribute the most net sales?"
        description="Regional net sales comparison"
        headers={['Region', 'Net Sales']}
        rows={regionalData.map((item) => [
          item.name,
          formatTooltipValue(item.netSales),
        ])}
      >
        {(width) => (
          <BarChart width={width} height={280} data={regionalData}>
            <CartesianGrid stroke="#dedccf" strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={{ fill: '#525c55', fontSize: 12 }} />
            <YAxis
              tickFormatter={formatAxisValue}
              width={95}
              tick={{ fill: '#525c55', fontSize: 12 }}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => formatTooltipValue(Number(value))}
            />
            <Bar
              dataKey="netSales"
              name="Net Sales"
              fill="#4f6b5d"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        )}
      </ChartPanel>

      {/* Top 10 SKUs */}
      <ChartPanel
        title="Which 10 SKUs generate the highest net sales?"
        description="Top 10 products ranked by net sales"
        headers={['SKU Code', 'Product Name', 'Net Sales', 'Quantity']}
        rows={skuData.map((item) => [
          item.code,
          item.name,
          formatTooltipValue(item.netSales),
          item.quantity,
        ])}
      >
        {(width) => (
          <BarChart
            width={width}
            height={320}
            data={skuData}
            layout="vertical"
            margin={{ left: 25, right: 25 }}
          >
            <CartesianGrid stroke="#dedccf" strokeDasharray="3 3" />
            <XAxis
              type="number"
              tickFormatter={formatAxisValue}
              tick={{ fill: '#525c55', fontSize: 12 }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={150}
              interval={0}
              tick={{ fill: '#202a25', fontSize: 11 }}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => formatTooltipValue(Number(value))}
            />
            <Bar
              dataKey="netSales"
              name="Net Sales"
              fill="#c87553"
              radius={[0, 4, 4, 0]}
            />
          </BarChart>
        )}
      </ChartPanel>

      {/* Brand contribution */}
      <ChartPanel
        title="How is net sales distributed across brands?"
        description="Brand contribution to total net sales"
        headers={['Brand', 'Net Sales', 'Share']}
        rows={brandData.map((item) => [
          item.name,
          formatTooltipValue(item.netSales),
          `${
            brandSales.net_value > 0
              ? ((item.netSales / brandSales.net_value) * 100).toFixed(2)
              : '0.00'
          }%`,
        ])}
      >
        {(width) => (
          <PieChart width={width} height={280}>
            <Pie
              data={brandData}
              dataKey="netSales"
              nameKey="name"
              cx="50%"
              cy="48%"
              innerRadius="42%"
              outerRadius="75%"
              paddingAngle={2}
              labelLine={false}
            >
              {brandData.map((item, index) => (
                <Cell
                  key={item.name}
                  fill={CHART_COLORS[index % CHART_COLORS.length]}
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => formatTooltipValue(Number(value))}
            />
            <Legend />
          </PieChart>
        )}
      </ChartPanel>
    </section>
  );
}
