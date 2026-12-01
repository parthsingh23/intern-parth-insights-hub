import type { paths } from './api-schema';

export type SalesQuery = NonNullable<paths['/sales']['get']['parameters']['query']>;

export type SalesResponse =
  paths['/sales']['get']['responses'][200]['content']['application/json'];

export type SalesItem = SalesResponse['items'][number];

export type RegionsResponse =
  paths['/regions']['get']['responses'][200]['content']['application/json'];

export type BrandsResponse =
  paths['/brands']['get']['responses'][200]['content']['application/json'];

const API_BASE_URL: string = process.env.NEXT_PUBLIC_API_URL ?? '';

if (!API_BASE_URL) {
  throw new Error(
    'NEXT_PUBLIC_API_URL is not defined. Please configure it in your .env file.',
  );
}

export async function getSales(query: SalesQuery): Promise<SalesResponse> {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) {
      params.append(key, String(value));
    }
  }

  const baseUrl = API_BASE_URL.replace(/\/+$/, '');
  const url = `${baseUrl}/sales?${params.toString()}`;

  const response = await fetch(url, {
    method: 'GET',
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch sales: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as SalesResponse;
}

export async function getRegions(): Promise<RegionsResponse> {
  const url = `${API_BASE_URL.replace(/\/+$/, '')}/regions`;

  const response = await fetch(url, {
    method: 'GET',
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch regions: ${response.status} ${response.statusText}`,
    );
  }

  return (await response.json()) as RegionsResponse;
}

export async function getBrands(): Promise<BrandsResponse> {
  const url = `${API_BASE_URL.replace(/\/+$/, '')}/brands`;

  const response = await fetch(url, {
    method: 'GET',
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch brands: ${response.status} ${response.statusText}`,
    );
  }

  return (await response.json()) as BrandsResponse;
}
