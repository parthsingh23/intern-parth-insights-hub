import Link from 'next/link';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '../lib/auth';

type HomeProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

export default async function Home({ searchParams }: HomeProps) {
  const params = await searchParams;
  const isForbidden = params.error === 'forbidden';
  const user = isForbidden ? await getCurrentUser() : null;

  if (isForbidden && !user) {
    redirect('/');
  }

  return (
    <main className="mx-auto flex max-w-5xl flex-col justify-between gap-10 py-4 md:py-10">
      {isForbidden && (
        <div
          role="alert"
          className="rounded-md border border-[#e3b7b0] bg-[var(--negative-soft)] px-4 py-3 text-sm font-medium text-[var(--negative)]"
        >
          You do not have permission to access that page.
        </div>
      )}

      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8 md:p-12">
        <p className="mb-4 text-[11px] font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
          Secondary Sales Intelligence
        </p>

        <h1 className="font-editorial max-w-2xl text-4xl leading-tight font-semibold tracking-tight text-[var(--primary)] sm:text-5xl">
          Sales insights, grounded in verified data.
        </h1>

        <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
          Monitor secondary sales performance, compare regional and brand trends, and
          query live PostgreSQL figures alongside company policy documents inside your
          assigned access scope.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          >
            Open Dashboard <span aria-hidden="true">→</span>
          </Link>

          <Link
            href="/sales"
            className="inline-flex items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]"
          >
            Browse Sales Data
          </Link>

          <Link
            href="/chat"
            className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-2.5 text-sm font-semibold text-[var(--primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]"
          >
            Ask AI Assistant
          </Link>
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4 text-xs font-medium tracking-wide text-[var(--text-secondary)]">
        <span>EMAMI INSIGHTS ANALYTICS HUB</span>
        <span>Secondary Sales Analytics</span>
      </footer>
    </main>
  );
}
