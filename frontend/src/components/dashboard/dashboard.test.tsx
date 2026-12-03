import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { KpisResponse, SalesSummaryResponse } from '../../lib/api';

import KpiGrid from './KpiGrid';
import ChartTable from './ChartTable';
import SalesCharts from './SalesCharts';

class ResizeObserverMock implements ResizeObserver {
  constructor(private callback: ResizeObserverCallback) {}

  observe(target: Element) {
    this.callback(
      [
        {
          target,
          contentRect: {
            width: 600,
          } as DOMRectReadOnly,
        } as ResizeObserverEntry,
      ],
      this,
    );
  }

  unobserve() {}

  disconnect() {}
}

const mockKpis: KpisResponse = {
  net_sales: 60984552.24,
  gross_sales: 61173055.1,
  returns_value: 188502.86,
  quantity: 568254,
  return_pct: 0.31,
  active_distributors: 24,
  active_skus: 23,
};

const mockSummary: SalesSummaryResponse = {
  net_value: 60984552.24,
  quantity: 568254,
  row_count: 100,
  groups: [
    {
      group: 'EM-1007',
      display_name: 'Kesh King Ayurvedic Oil 200 ml',
      net_value: 3956206.23,
      quantity: 1200,
      row_count: 50,
    },
  ],
};

const emptySummary: SalesSummaryResponse = {
  net_value: 0,
  quantity: 0,
  row_count: 0,
  groups: [],
};

describe('Dashboard components', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders all four KPI cards with their values', () => {
    render(<KpiGrid kpis={mockKpis} />);

    expect(screen.getByText('Net Sales')).toBeInTheDocument();
    expect(screen.getByText('Quantity Sold')).toBeInTheDocument();
    expect(screen.getByText('Return Rate')).toBeInTheDocument();
    expect(screen.getByText('Active Distributors')).toBeInTheDocument();

    expect(screen.getByText('₹6.10 Cr')).toBeInTheDocument();
    expect(screen.getByText('5,68,254')).toBeInTheDocument();
    expect(screen.getByText('0.31%')).toBeInTheDocument();
    expect(screen.getByText('24')).toBeInTheDocument();
  });

  it('preserves the exact net sales value in the tooltip', () => {
    render(<KpiGrid kpis={mockKpis} />);

    expect(screen.getByText('₹6.10 Cr')).toHaveAttribute('title', '₹6,09,84,552.24');
  });

  it('renders chart table headers and data rows', () => {
    render(
      <ChartTable
        headers={['SKU Code', 'Product Name', 'Net Sales']}
        rows={[['EM-1007', 'Kesh King Ayurvedic Oil 200 ml', '₹39,56,206.23']]}
      />,
    );

    expect(screen.getByRole('columnheader', { name: 'SKU Code' })).toBeInTheDocument();

    expect(
      screen.getByRole('columnheader', { name: 'Product Name' }),
    ).toBeInTheDocument();

    expect(screen.getByText('Kesh King Ayurvedic Oil 200 ml')).toBeInTheDocument();

    expect(screen.getByText('₹39,56,206.23')).toBeInTheDocument();
  });

  it('renders all four dashboard chart titles', () => {
    render(
      <SalesCharts
        monthlySales={mockSummary}
        regionalSales={mockSummary}
        topSkus={mockSummary}
        brandSales={mockSummary}
      />,
    );

    expect(
      screen.getByText('How has net sales changed over time?'),
    ).toBeInTheDocument();

    expect(
      screen.getByText('Which regions contribute the most net sales?'),
    ).toBeInTheDocument();

    expect(
      screen.getByText('Which 10 SKUs generate the highest net sales?'),
    ).toBeInTheDocument();

    expect(
      screen.getByText('How is net sales distributed across brands?'),
    ).toBeInTheDocument();
  });

  it('switches a chart to table view and back', async () => {
    const user = userEvent.setup();

    render(
      <SalesCharts
        monthlySales={mockSummary}
        regionalSales={mockSummary}
        topSkus={mockSummary}
        brandSales={mockSummary}
      />,
    );

    const toggleButtons = screen.getAllByRole('button', {
      name: 'View as table',
    });

    await user.click(toggleButtons[0]);

    expect(screen.getByRole('columnheader', { name: 'Month' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View chart' }));

    expect(
      screen.queryByRole('columnheader', { name: 'Month' }),
    ).not.toBeInTheDocument();
  });

  it('shows an empty state when chart data is unavailable', () => {
    render(
      <SalesCharts
        monthlySales={emptySummary}
        regionalSales={emptySummary}
        topSkus={emptySummary}
        brandSales={emptySummary}
      />,
    );

    expect(screen.getAllByRole('status')).toHaveLength(4);

    expect(
      screen.getAllByText('No data available for the selected filters.'),
    ).toHaveLength(4);
  });
});
