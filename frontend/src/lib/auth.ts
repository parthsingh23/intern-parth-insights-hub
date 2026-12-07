import 'server-only';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import type { AuthenticatedUser } from './auth-types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

if (!API_BASE_URL) {
  throw new Error('NEXT_PUBLIC_API_URL is not configured.');
}

const BASE_URL = API_BASE_URL.replace(/\/+$/, '');

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get('access_token')?.value;

  if (!accessToken) {
    return null;
  }

  const response = await fetch(`${BASE_URL}/auth/me`, {
    method: 'GET',
    headers: {
      Cookie: `access_token=${accessToken}`,
    },
    cache: 'no-store',
  });

  if (response.status === 401 || response.status === 403) {
    return null;
  }

  if (!response.ok) {
    throw new Error(
      `Unable to verify the current session: ${response.status} ${response.statusText}`,
    );
  }

  return (await response.json()) as AuthenticatedUser;
}

export async function requirePermission(
  permission: keyof AuthenticatedUser['permissions'],
): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login');
  }

  if (!user.permissions[permission]) {
    redirect('/?error=forbidden');
  }

  return user;
}
