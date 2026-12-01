import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import FilterBar from './FilterBar';
import Pagination from './Pagination';
import ClearFilters from './ClearFilters';
import Loading from '../app/sales/loading';

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(),
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
}));

const mockPush = vi.fn();

let mockSearchParams = new URLSearchParams();

function renderWithNavigation(ui: React.ReactNode) {
  vi.mocked(usePathname).mockReturnValue('/sales');
  vi.mocked(useRouter).mockReturnValue({
    push: mockPush,
  } as unknown as ReturnType<typeof useRouter>);
  vi.mocked(useSearchParams).mockReturnValue(
    mockSearchParams as ReturnType<typeof useSearchParams>,
  );

  return render(ui);
}

describe('Sales frontend components', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockSearchParams = new URLSearchParams();
  });

  afterEach(() => {
    cleanup();
  });

  it('updates the URL when a region is selected', async () => {
    const user = userEvent.setup();

    renderWithNavigation(
      <FilterBar regions={['North', 'South', 'East', 'West']} brands={[]} />,
    );

    await user.selectOptions(screen.getByLabelText('Region'), 'West');

    expect(mockPush).toHaveBeenCalledWith('/sales?region=West');
  });

  it('removes the page parameter when a filter changes', async () => {
    const user = userEvent.setup();
    mockSearchParams = new URLSearchParams('page=3&brand=Navratna');

    renderWithNavigation(
      <FilterBar regions={['West']} brands={['Navratna', 'BoroPlus']} />,
    );

    await user.selectOptions(screen.getByLabelText('Region'), 'West');

    expect(mockPush).toHaveBeenCalledWith('/sales?brand=Navratna&region=West');
  });

  it('restores filter values from the URL', () => {
    mockSearchParams = new URLSearchParams(
      'region=West&brand=Navratna&channel=Chemist&is_return=false',
    );

    renderWithNavigation(
      <FilterBar regions={['West', 'East']} brands={['Navratna']} />,
    );

    expect(screen.getByLabelText('Region')).toHaveValue('West');
    expect(screen.getByLabelText('Brand')).toHaveValue('Navratna');
    expect(screen.getByLabelText('Channel')).toHaveValue('Chemist');
    expect(screen.getByLabelText('Return Status')).toHaveValue('false');
  });

  it('navigates to the next page while preserving existing filters', async () => {
    const user = userEvent.setup();
    mockSearchParams = new URLSearchParams('region=West&page=1');

    renderWithNavigation(<Pagination currentPage={1} total={1359} pageSize={50} />);

    await user.click(screen.getByRole('button', { name: /next/i }));

    expect(mockPush).toHaveBeenCalledWith('/sales?region=West&page=2');
  });

  it('clears all filters by navigating to the base sales URL', async () => {
    const user = userEvent.setup();

    renderWithNavigation(<ClearFilters />);

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    expect(mockPush).toHaveBeenCalledWith('/sales');
  });

  it('renders the sales loading skeleton with eight rows', () => {
    render(<Loading />);

    expect(
      screen.getByRole('heading', { name: /loading sales data/i }),
    ).toBeInTheDocument();

    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(9); // One header row + eight skeleton rows
  });
});
