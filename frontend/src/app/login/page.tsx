import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import LoginForm from '../../components/auth/LoginForm';
import { getCurrentUser } from '../../lib/auth';

export const metadata: Metadata = {
  title: 'Login | Emami Insights Analytics Hub',
  description: 'Sign in to access the Emami Insights Analytics Hub.',
};

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function getSafeRedirectPath(value: unknown): string {
  if (
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !value.includes('\\')
  ) {
    return value;
  }

  return '/dashboard';
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getCurrentUser();

  const params = await searchParams;
  const redirectTo = getSafeRedirectPath(params.next);

  if (user) {
    redirect(redirectTo);
  }

  return (
    <main className="login-page">
      <section className="login-container">
        <div className="login-brand">
          <div className="login-brand-mark" aria-hidden="true">
            EI
          </div>
          <span>EMAMI INSIGHTS</span>
        </div>

        <div className="login-heading">
          <p className="login-eyebrow">ANALYTICS HUB</p>
          <h1>Welcome back</h1>
          <p>
            Sign in with your assigned account to access sales insights, performance
            metrics, and analytics.
          </p>
        </div>

        <div className="login-form-container">
          <LoginForm redirectTo={redirectTo} />
        </div>

        <footer className="login-footer">
          <span>EMAMI INSIGHTS ANALYTICS HUB</span>
          <span>Authorized access only</span>
        </footer>
      </section>
    </main>
  );
}
