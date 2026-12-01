import type { SalesItem } from '../lib/api';
import { formatInr } from '../lib/formatInr';
import ClearFilters from './ClearFilters';

type DataTableProps = {
  items: SalesItem[];
};

export default function DataTable({ items }: DataTableProps) {
  return (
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
          {items.length > 0 ? (
            items.map((item) => (
              <tr key={item['Invoice No']}>
                <td>{item['Invoice Date']}</td>
                <td>{item['Distributor Name']}</td>
                <td>{item['SKU Code']}</td>
                <td>{item['Brand']}</td>
                <td>{item['Channel']}</td>
                <td>{item['Qty']}</td>
                <td>{formatInr(item['Net Value (INR)'])}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7}>
                <div className="empty-state">
                  <p>No sales match these filters</p>
                  <ClearFilters />
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
