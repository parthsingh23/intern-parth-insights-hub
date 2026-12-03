'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import ClearFilters from './ClearFilters';
import {
  DATE_PRESETS,
  getSelectedDatePreset,
  isValidSalesDate,
  MAX_FILTER_DATE,
  MIN_SALES_DATE,
  type DatePreset,
} from '../lib/date-utils';

type FilterBarProps = {
  regions: string[];
  brands: string[];
};

export default function FilterBar({ regions, brands }: FilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentQuery = searchParams.toString();

  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') ?? '');

  const [dateTo, setDateTo] = useState(searchParams.get('date_to') ?? '');

  const [dateInputError, setDateInputError] = useState('');

  const isInvalidDateRange = Boolean(dateFrom && dateTo) && dateFrom > dateTo;

  const fromDateMax = isValidSalesDate(dateTo) ? dateTo : MAX_FILTER_DATE;

  const toDateMin = isValidSalesDate(dateFrom) ? dateFrom : MIN_SALES_DATE;

  const isInitialRender = useRef(true);

  useEffect(() => {
    setDateFrom(searchParams.get('date_from') ?? '');
    setDateTo(searchParams.get('date_to') ?? '');
    setDateInputError('');
  }, [currentQuery]);

  useEffect(() => {
    if (isInitialRender.current) {
      isInitialRender.current = false;
      return;
    }

    const params = new URLSearchParams(currentQuery);

    const currentDateFrom = params.get('date_from') ?? '';
    const currentDateTo = params.get('date_to') ?? '';

    if (
      isInvalidDateRange ||
      dateInputError ||
      (dateFrom !== '' && !isValidSalesDate(dateFrom)) ||
      (dateTo !== '' && !isValidSalesDate(dateTo)) ||
      (currentDateFrom === dateFrom && currentDateTo === dateTo)
    ) {
      return;
    }

    const timer = setTimeout(() => {
      if (dateFrom) {
        params.set('date_from', dateFrom);
      } else {
        params.delete('date_from');
      }

      if (dateTo) {
        params.set('date_to', dateTo);
      } else {
        params.delete('date_to');
      }

      params.delete('page');

      const queryString = params.toString();

      router.push(queryString ? `${pathname}?${queryString}` : pathname);
    }, 500);

    return () => clearTimeout(timer);
  }, [
    dateFrom,
    dateTo,
    currentQuery,
    pathname,
    router,
    isInvalidDateRange,
    dateInputError,
  ]);

  function handleDateChange(field: 'from' | 'to', value: string) {
    setDateInputError('');

    if (field === 'from') {
      setDateFrom(value);
    } else {
      setDateTo(value);
    }
  }

  function handleDateBlur(value: string) {
    if (value === '') {
      setDateInputError('');
      return;
    }

    if (!isValidSalesDate(value)) {
      setDateInputError(
        `Choose a date between ${MIN_SALES_DATE} and ${MAX_FILTER_DATE}.`,
      );
    } else {
      setDateInputError('');
    }
  }

  function handlePresetChange(value: string) {
    setDateInputError('');

    if (!value) {
      setDateFrom('');
      setDateTo('');
      return;
    }

    const preset = DATE_PRESETS[value as DatePreset];

    setDateFrom(preset.dateFrom);
    setDateTo(preset.dateTo);
  }

  function updateFilter(key: string, value: string) {
    const params = new URLSearchParams(currentQuery);

    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }

    params.delete('page');

    const queryString = params.toString();

    router.push(queryString ? `${pathname}?${queryString}` : pathname);
  }

  return (
    <section className="filter-bar" aria-label="Sales filters">
      <div className="filter-header">
        <h2>Filters</h2>
        <ClearFilters />
      </div>

      <div className="filter-controls">
        <div className="filter-group">
          <label htmlFor="region">Region</label>
          <select
            id="region"
            name="region"
            value={searchParams.get('region') ?? ''}
            onChange={(event) => updateFilter('region', event.target.value)}
          >
            <option value="">All Regions</option>
            {regions.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="brand">Brand</label>
          <select
            id="brand"
            name="brand"
            value={searchParams.get('brand') ?? ''}
            onChange={(event) => updateFilter('brand', event.target.value)}
          >
            <option value="">All Brands</option>
            {brands.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="channel">Channel</label>
          <select
            id="channel"
            name="channel"
            value={searchParams.get('channel') ?? ''}
            onChange={(event) => updateFilter('channel', event.target.value)}
          >
            <option value="">All Channels</option>
            <option value="General Trade">General Trade</option>
            <option value="Chemist">Chemist</option>
            <option value="Modern Trade">Modern Trade</option>
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="is_return">Return Status</label>
          <select
            id="is_return"
            name="is_return"
            value={searchParams.get('is_return') ?? ''}
            onChange={(event) => updateFilter('is_return', event.target.value)}
          >
            <option value="">All Sales</option>
            <option value="true">Returned</option>
            <option value="false">Non-returned</option>
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="date-preset">Date Range Preset</label>
          <select
            id="date-preset"
            name="date-preset"
            value={getSelectedDatePreset(dateFrom, dateTo)}
            onChange={(event) => handlePresetChange(event.target.value)}
          >
            <option value="">Custom Range</option>
            {Object.entries(DATE_PRESETS).map(([key, preset]) => (
              <option key={key} value={key}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>

        <div className="date-range-group">
          <div className="filter-group">
            <label htmlFor="date_from">From Date</label>
            <input
              id="date_from"
              name="date_from"
              type="date"
              min={MIN_SALES_DATE}
              max={fromDateMax}
              value={dateFrom}
              onChange={(event) => handleDateChange('from', event.target.value)}
              onBlur={(event) => handleDateBlur(event.target.value)}
            />
          </div>

          <div className="filter-group">
            <label htmlFor="date_to">To Date</label>
            <input
              id="date_to"
              name="date_to"
              type="date"
              min={toDateMin}
              max={MAX_FILTER_DATE}
              value={dateTo}
              onChange={(event) => handleDateChange('to', event.target.value)}
              onBlur={(event) => handleDateBlur(event.target.value)}
            />
          </div>

          {isInvalidDateRange && (
            <p className="date-error" role="alert">
              To Date cannot be earlier than From Date.
            </p>
          )}

          {dateInputError && (
            <p className="date-error" role="alert">
              {dateInputError}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
