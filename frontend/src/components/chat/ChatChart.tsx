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

const TOOLTIP_STYLE = {
  borderRadius: '6px',
  borderColor: '#dedccf',
  backgroundColor: '#ffffff',
  color: '#202a25',
  fontSize: '12px',
};

export default function ChatChart({ chart }: { chart: ChatChartPayload }) {
  return (
    <div className="h-64 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
      <ResponsiveContainer width="100%" height="100%">
        {chart.chart_type === 'line' ? (
          <LineChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey={chart.x_key} tick={{ fill: '#525c55', fontSize: 11 }} />
            <YAxis tick={{ fill: '#525c55', fontSize: 11 }} width={80} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Line
              type="monotone"
              dataKey={chart.y_key}
              stroke="var(--primary)"
              strokeWidth={2.5}
              dot={{ r: 3, fill: '#c87553' }}
              activeDot={{ r: 5, fill: '#183d35' }}
            />
          </LineChart>
        ) : (
          <BarChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey={chart.x_key} tick={{ fill: '#525c55', fontSize: 11 }} />
            <YAxis tick={{ fill: '#525c55', fontSize: 11 }} width={80} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey={chart.y_key} fill="var(--primary)" radius={[4, 4, 0, 0]} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
