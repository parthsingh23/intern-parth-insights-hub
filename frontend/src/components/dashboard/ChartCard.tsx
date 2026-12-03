import type { ReactNode } from 'react';

type ChartCardProps = {
  title: string;
  description: string;
  children: ReactNode;
};

export default function ChartCard({ title, description, children }: ChartCardProps) {
  return (
    <article className="chart-card">
      <header className="chart-card-header">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </header>

      <div className="chart-card-content">{children}</div>
    </article>
  );
}
