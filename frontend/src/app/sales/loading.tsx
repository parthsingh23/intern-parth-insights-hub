export default function Loading() {
  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-5">
      <h1 className="text-xl font-bold tracking-tight text-slate-900">
        Loading sales data....
      </h1>

      <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase">
            <tr>
              <th scope="col" className="border-b border-slate-200 px-4 py-3">
                Date
              </th>
              <th scope="col" className="border-b border-slate-200 px-4 py-3">
                Distributor
              </th>
              <th scope="col" className="border-b border-slate-200 px-4 py-3">
                SKU
              </th>
              <th scope="col" className="border-b border-slate-200 px-4 py-3">
                Brand
              </th>
              <th scope="col" className="border-b border-slate-200 px-4 py-3">
                Channel
              </th>
              <th scope="col" className="border-b border-slate-200 px-4 py-3">
                Quantity
              </th>
              <th scope="col" className="border-b border-slate-200 px-4 py-3">
                Net Value (INR)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: 8 }).map((_, index) => (
              <tr key={index}>
                {Array.from({ length: 7 }).map((__, cellIndex) => (
                  <td key={cellIndex} className="px-4 py-3">
                    <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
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
