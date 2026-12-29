export default function DashboardLoading() {
  return (
    <main
      className="mx-auto flex max-w-7xl flex-col gap-6"
      aria-label="Loading dashboard"
    >
      <div className="flex flex-col gap-2 border-b border-[var(--border)] pb-4">
        <div className="h-3 w-40 animate-pulse rounded bg-[var(--surface-muted)]" />
        <div className="h-9 w-56 animate-pulse rounded bg-[var(--surface-muted)]" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-[var(--surface-muted)]" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            className="h-36 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
            key={index}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            className="h-80 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
            key={index}
          />
        ))}
      </div>
    </main>
  );
}
