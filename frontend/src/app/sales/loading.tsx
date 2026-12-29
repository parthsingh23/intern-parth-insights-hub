export default function Loading() {
  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5">
      <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[var(--primary)]">
        Loading sales data...
      </h1>

      <div className="w-full overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-[var(--surface-subtle)] text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
            <tr>
              <th scope="col" className="border-b border-[var(--border)] px-4 py-3">
                Date
              </th>
              <th scope="col" className="border-b border-[var(--border)] px-4 py-3">
                Distributor
              </th>
              <th scope="col" className="border-b border-[var(--border)] px-4 py-3">
                SKU
              </th>
              <th scope="col" className="border-b border-[var(--border)] px-4 py-3">
                Brand
              </th>
              <th scope="col" className="border-b border-[var(--border)] px-4 py-3">
                Channel
              </th>
              <th scope="col" className="border-b border-[var(--border)] px-4 py-3">
                Quantity
              </th>
              <th scope="col" className="border-b border-[var(--border)] px-4 py-3">
                Net Value (INR)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {Array.from({ length: 8 }).map((_, index) => (
              <tr key={index}>
                {Array.from({ length: 7 }).map((__, cellIndex) => (
                  <td key={cellIndex} className="px-4 py-3">
                    <div className="h-4 w-24 animate-pulse rounded bg-[var(--surface-muted)]" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
