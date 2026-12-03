type ChartTableProps = {
  headers: string[];
  rows: (string | number)[][];
};

export default function ChartTable({ headers, rows }: ChartTableProps) {
  return (
    <div className="chart-table-wrapper">
      <table className="chart-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.map((row, index) => (
            <tr key={`${String(row[0])}-${index}`}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
