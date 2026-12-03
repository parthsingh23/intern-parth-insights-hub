export default function DashboardLoading() {
  return (
    <main className="dashboard-page" aria-label="Loading dashboard">
      <div className="dashboard-heading">
        <div>
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-text" />
        </div>
      </div>

      <div className="dashboard-skeleton-grid">
        {Array.from({ length: 4 }).map((_, index) => (
          <div className="skeleton dashboard-skeleton-card" key={index} />
        ))}
      </div>

      <div className="dashboard-skeleton-grid">
        {Array.from({ length: 4 }).map((_, index) => (
          <div className="skeleton dashboard-skeleton-chart" key={index} />
        ))}
      </div>
    </main>
  );
}
