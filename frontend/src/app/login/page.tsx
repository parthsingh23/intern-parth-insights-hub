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
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-indigo-50/40 to-slate-100 p-4 sm:p-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-6 flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-xs"
            aria-hidden="true"
          >
            EI
          </div>
          <span className="text-sm font-bold tracking-wider text-slate-900">
            EMAMI INSIGHTS
          </span>
        </div>

        <div className="mb-6">
          <p className="text-xs font-semibold tracking-widest text-indigo-600 uppercase">
            ANALYTICS HUB
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
            Welcome back
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Sign in with your assigned account to access sales insights, performance
            metrics, and analytics.
          </p>
        </div>

        <div>
          <LoginForm redirectTo={redirectTo} />
        </div>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-[11px] font-medium tracking-wide text-slate-500">
          <span>EMAMI INSIGHTS ANALYTICS HUB</span>
          <span>Authorized access only</span>
        </footer>
      </section>
    </main>
  );
}
