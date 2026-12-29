'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

type PaginationProps = {
  currentPage: number;
  total: number;
  pageSize: number;
};

export default function Pagination({ currentPage, total, pageSize }: PaginationProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const totalPages = Math.ceil(total / pageSize);

  const [pageInput, setPageInput] = useState(String(currentPage));

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  function goToPage(page: number) {
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > totalPages ||
      page === currentPage
    ) {
      return;
    }

    const params = new URLSearchParams(searchParams.toString());
    params.set('page', String(page));

    router.push(`${pathname}?${params.toString()}`);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const requestedPage = Number(pageInput);

    if (
      !Number.isSafeInteger(requestedPage) ||
      requestedPage < 1 ||
      requestedPage > totalPages
    ) {
      setPageInput(String(currentPage));
      return;
    }

    goToPage(requestedPage);
  }

  if (totalPages <= 1) return null;

  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
      aria-label="Sales table pagination"
    >
      <button
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        onClick={() => goToPage(currentPage - 1)}
        disabled={currentPage <= 1}
      >
        <span aria-hidden="true">&larr;</span>
        Previous
      </button>

      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-secondary)]">
        <span>Page</span>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="number"
            min={1}
            max={totalPages}
            step={1}
            value={pageInput}
            onChange={(event) => setPageInput(event.target.value)}
            aria-label="Enter page number"
            className="w-16 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-center text-sm text-[var(--foreground)] tabular-nums outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15"
          />

          <button
            type="submit"
            className="cursor-pointer rounded-md bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover)]"
          >
            Go
          </button>
        </form>

        <span className="tabular-nums">of {totalPages}</span>
      </div>

      <button
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        onClick={() => goToPage(currentPage + 1)}
        disabled={currentPage >= totalPages}
      >
        Next
        <span aria-hidden="true">&rarr;</span>
      </button>
    </nav>
  );
}
