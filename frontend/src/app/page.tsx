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
    <main className="mx-auto flex max-w-5xl flex-col justify-between gap-8 py-4 md:py-8">
      {isForbidden && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          You do not have permission to access that page.
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs md:p-12">
        <p className="mb-3 inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold tracking-wider text-indigo-700 uppercase">
          SECONDARY SALES ANALYTICS
        </p>

        <h1 className="max-w-2xl text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Sales insights, all in one place.
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
          Explore sales performance, regional trends and product-level data through the
          Emami Analytics Hub.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Open Dashboard <span aria-hidden="true">→</span>
          </Link>

          <Link
            href="/sales"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
          >
            Browse Sales Data
          </Link>
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs font-medium tracking-wide text-slate-500">
        <span>EMAMI INSIGHTS ANALYTICS HUB</span>
        <span>Secondary Sales Analytics</span>
      </footer>
    </main>
  );
}
