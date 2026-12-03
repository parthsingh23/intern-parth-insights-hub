import Link from 'next/link';

export default function Home() {
  return (
    <main className="home-page">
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
