import type { ReactNode } from 'react';

type ChartCardProps = {
  title: string;
  description: string;
  children: ReactNode;
};

export default function ChartCard({ title, description, children }: ChartCardProps) {
  return (
    <article className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
      <header className="mb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{description}</p>
        </div>
      </header>

      <div className="flex flex-1 flex-col">{children}</div>
    </article>
  );
}
