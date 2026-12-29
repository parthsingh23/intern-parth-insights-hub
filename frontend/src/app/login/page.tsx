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
    <main className="flex min-h-screen items-center justify-center bg-[var(--background)] p-4 sm:p-6">
      <section className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-10">
        <div className="mb-7 flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-md bg-[var(--primary)] text-xs font-semibold tracking-wider text-[#f4f0e7]"
            aria-hidden="true"
          >
            EI
          </div>
          <div className="flex flex-col">
            <span className="font-editorial text-lg leading-none font-semibold text-[var(--primary)]">
              Emami
            </span>
            <span className="mt-1 text-[10px] font-medium tracking-[0.14em] text-[var(--text-secondary)] uppercase">
              Insights Analytics Hub
            </span>
          </div>
        </div>

        <div className="mb-6">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
            Authorized Access
          </p>
          <h1 className="font-editorial mt-1.5 text-3xl font-semibold tracking-tight text-[var(--foreground)]">
            Welcome back
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            Sign in with your assigned account to access sales dashboards, filtered
            records, and the analytics assistant.
          </p>
        </div>

        <LoginForm redirectTo={redirectTo} />

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4 text-[11px] font-medium tracking-wide text-[var(--text-secondary)]">
          <span>EMAMI INSIGHTS HUB</span>
          <span>Scoped access only</span>
        </footer>
      </section>
    </main>
  );
}
