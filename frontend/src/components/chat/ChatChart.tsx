'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export type ChatChartPayload = {
  chart_type: 'bar' | 'line';
  x_key: string;
  y_key: string;
  data: Array<Record<string, string | number>>;
};

export default function ChatChart({ chart }: { chart: ChatChartPayload }) {
  return (
    <div className="h-64 w-full rounded-lg border border-(--border) bg-(--surface) p-3">
      <ResponsiveContainer width="100%" height="100%">
        {chart.chart_type === 'line' ? (
          <LineChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey={chart.x_key} tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={80} />
            <Tooltip />
            <Line
              type="monotone"
              dataKey={chart.y_key}
              stroke="var(--primary)"
              strokeWidth={2}
              dot={{ r: 3 }}
            />
          </LineChart>
        ) : (
          <BarChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey={chart.x_key} tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={80} />
            <Tooltip />
            <Bar dataKey={chart.y_key} fill="var(--primary)" radius={[4, 4, 0, 0]} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
