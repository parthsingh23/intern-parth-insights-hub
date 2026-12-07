import type { LoginResponse } from './auth-types';

function getSafeLoginError(status: number): string {
  if (status === 401) {
    return 'Invalid username or password. Please check your credentials and try again.';
  }

  if (status === 403) {
    return 'Your account is disabled. Please contact your administrator.';
  }

  if (status === 429) {
    return 'Too many sign-in attempts. Please wait before trying again.';
  }

  if (status >= 500) {
    return 'Sign-in is temporarily unavailable. Please try again later.';
  }

  return 'We could not complete your sign-in. Please try again.';
}

export async function login(
  username: string,
  password: string,
): Promise<LoginResponse> {
  let response: Response;

  try {
    response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    throw new Error(
      'Unable to connect to the authentication service. Please try again.',
    );
  }

  if (!response.ok) {
    throw new Error(getSafeLoginError(response.status));
  }

  return (await response.json()) as LoginResponse;
}

export async function logout(): Promise<void> {
  let response: Response;

  try {
    response = await fetch('/api/auth/logout', {
      method: 'POST',
    });
  } catch {
    throw new Error('Unable to complete sign-out. Please try again.');
  }

  if (!response.ok) {
    throw new Error('We could not complete your sign-out. Please try again.');
  }
}
