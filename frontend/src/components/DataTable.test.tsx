import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import DataTable from './DataTable';
import type { SalesItem } from '../lib/api';

vi.mock('./ClearFilters', () => ({
  default: () => <button type="button">Clear filters</button>,
}));

const sampleSale: SalesItem = {
  'Invoice No': 'INV-001',
  'Invoice Date': '2025-04-01',
  Region: 'East',
  State: 'West Bengal',
  'Dist Code': 'DIST-001',
  'Distributor Name': 'Kolkata Distributor',
  'SKU Code': 'SKU-001',
  'SKU Name': 'BoroPlus Cream',
  Brand: 'BoroPlus',
  Channel: 'General Trade',
  Qty: 10,
  'Net Value (INR)': 12345.5,
  is_return: false,
};

describe('DataTable', () => {
  it('renders sales data with the expected columns', () => {
    render(<DataTable items={[sampleSale]} />);

    expect(screen.getByRole('columnheader', { name: 'Date' })).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: 'Distributor' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'SKU' })).toBeInTheDocument();
    expect(screen.getByText('Kolkata Distributor')).toBeInTheDocument();
    expect(screen.getByText('BoroPlus')).toBeInTheDocument();
  });

  it('formats net value using Indian digit grouping', () => {
    render(<DataTable items={[sampleSale]} />);

    const row = screen.getByRole('row', { name: /Kolkata Distributor/ });

    expect(within(row).getByText('12,345.50')).toBeInTheDocument();
  });

  it('renders the required empty state when no sales exist', () => {
    render(<DataTable items={[]} />);

    expect(screen.getByText('No sales match these filters')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('renders the quantity and invoice date correctly', () => {
    render(<DataTable items={[sampleSale]} />);

    const row = screen.getByRole('row', { name: /Kolkata Distributor/ });

    expect(within(row).getByText('2025-04-01')).toBeInTheDocument();
    expect(within(row).getByText('10')).toBeInTheDocument();
  });
});
