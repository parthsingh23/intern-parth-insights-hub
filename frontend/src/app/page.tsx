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
    <main className="home-page">
      {isForbidden && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          You do not have permission to access that page.
        </div>
      )}

      <section className="home-intro">
        <p className="home-eyebrow">SECONDARY SALES ANALYTICS</p>

        <h1>Sales insights, all in one place.</h1>

        <p className="home-description">
          Explore sales performance, regional trends and product-level data through the
          Emami Analytics Hub.
        </p>

        <div className="home-actions">
          <Link href="/dashboard" className="home-primary-link">
            Open Dashboard <span aria-hidden="true">→</span>
          </Link>

          <Link href="/sales" className="home-secondary-link">
            Browse Sales Data
          </Link>
        </div>
      </section>

      <footer className="home-footer">
        <span>EMAMI INSIGHTS ANALYTICS HUB</span>
        <span>Secondary Sales Analytics</span>
      </footer>
    </main>
  );
}
