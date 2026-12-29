import type { ReactNode } from 'react';

type ChartCardProps = {
  title: string;
  description: string;
  children: ReactNode;
};

export default function ChartCard({ title, description, children }: ChartCardProps) {
  return (
    <article className="flex flex-col rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
      <header className="mb-3 border-b border-[var(--border)] pb-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>
        </div>
      </header>

      <div className="flex flex-1 flex-col">{children}</div>
    </article>
  );
}
