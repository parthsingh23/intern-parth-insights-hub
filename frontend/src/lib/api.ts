import 'server-only';
import { redirect } from 'next/navigation';

import { cookies } from 'next/headers';
import type { paths } from './api-schema';

export type SalesQuery = NonNullable<paths['/sales']['get']['parameters']['query']>;

export type SalesResponse =
  paths['/sales']['get']['responses'][200]['content']['application/json'];

export type SalesItem = SalesResponse['items'][number];

export type KpisQuery = NonNullable<paths['/kpis']['get']['parameters']['query']>;

export type KpisResponse =
  paths['/kpis']['get']['responses'][200]['content']['application/json'];

export type SalesSummaryQuery = NonNullable<
  paths['/sales/summary']['get']['parameters']['query']
>;

export type SalesSummaryResponse =
  paths['/sales/summary']['get']['responses'][200]['content']['application/json'];

export type RegionsResponse =
  paths['/regions']['get']['responses'][200]['content']['application/json'];

export type BrandsResponse =
  paths['/brands']['get']['responses'][200]['content']['application/json'];

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '';

if (!API_BASE_URL) {
  throw new Error(
    'NEXT_PUBLIC_API_URL is not defined. Please configure it in your .env file.',
  );
}

const BASE_URL = API_BASE_URL.replace(/\/+$/, '');

function buildQueryString(query: object): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) {
      params.append(key, String(value));
    }
  }

  return params.toString();
}

async function get<T>(endpoint: string, query?: object): Promise<T> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get('access_token')?.value;

  const queryString = query ? buildQueryString(query) : '';

  const url = queryString
    ? `${BASE_URL}${endpoint}?${queryString}`
    : `${BASE_URL}${endpoint}`;

  const headers = new Headers();

  if (accessToken) {
    headers.set('Cookie', `access_token=${accessToken}`);
  }

  const response = await fetch(url, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });

  if (response.status === 401) {
    redirect('/login');
  }

  if (!response.ok) {
    throw new Error(
      `Failed to fetch ${endpoint}: ${response.status} ${response.statusText}`,
    );
  }

  return (await response.json()) as T;
}

export async function getSales(query: SalesQuery): Promise<SalesResponse> {
  return get<SalesResponse>('/sales', query);
}

export async function getKpis(query: KpisQuery): Promise<KpisResponse> {
  return get<KpisResponse>('/kpis', query);
}

export async function getSalesSummary(
  query: SalesSummaryQuery,
): Promise<SalesSummaryResponse> {
  return get<SalesSummaryResponse>('/sales/summary', query);
}

export async function getRegions(): Promise<RegionsResponse> {
  return get<RegionsResponse>('/regions');
}

export async function getBrands(): Promise<BrandsResponse> {
  return get<BrandsResponse>('/brands');
}
