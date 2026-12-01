export default function Loading() {
  return (
    <main>
      <h1>Loading sales data....</h1>

      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Distributor</th>
              <th scope="col">SKU</th>
              <th scope="col">Brand</th>
              <th scope="col">Channel</th>
              <th scope="col">Quantity</th>
              <th scope="col">Net Value (INR)</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 8 }).map((_, index) => (
              <tr key={index}>
                <td>
                  <div className="skeleton"></div>
                </td>
                <td>
                  <div className="skeleton"></div>
                </td>
                <td>
                  <div className="skeleton"></div>
                </td>
                <td>
                  <div className="skeleton"></div>
                </td>
                <td>
                  <div className="skeleton"></div>
                </td>
                <td>
                  <div className="skeleton"></div>
                </td>
                <td>
                  <div className="skeleton"></div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
