type ChartTableProps = {
  headers: string[];
  rows: (string | number)[][];
};

export default function ChartTable({ headers, rows }: ChartTableProps) {
  return (
    <div className="max-h-80 w-full overflow-auto rounded-lg border border-slate-200">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase">
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                scope="col"
                className="border-b border-slate-200 px-3.5 py-2.5 whitespace-nowrap"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row, index) => (
            <tr
              key={`${String(row[0])}-${index}`}
              className="transition hover:bg-slate-50/80"
            >
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="px-3.5 py-2.5 whitespace-nowrap text-slate-700 tabular-nums"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
