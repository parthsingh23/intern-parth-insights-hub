type ChartTableProps = {
  headers: string[];
  rows: (string | number)[][];
};

export default function ChartTable({ headers, rows }: ChartTableProps) {
  return (
    <div className="max-h-80 w-full overflow-auto rounded-md border border-[var(--border)]">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 bg-[var(--surface-subtle)] text-[11px] font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                scope="col"
                className="border-b border-[var(--border)] px-3.5 py-2.5 whitespace-nowrap"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)]">
          {rows.map((row, index) => (
            <tr
              key={`${String(row[0])}-${index}`}
              className="transition hover:bg-[var(--surface-subtle)]"
            >
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="px-3.5 py-2.5 whitespace-nowrap text-[var(--foreground)] tabular-nums"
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
