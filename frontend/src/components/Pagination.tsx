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
    <nav className="pagination" aria-label="Sales table pagination">
      <button
        className="pagination-button"
        type="button"
        onClick={() => goToPage(currentPage - 1)}
        disabled={currentPage <= 1}
      >
        <span aria-hidden="true">&larr;</span>
        Previous
      </button>

      <div className="pagination-info">
        <span>Page</span>

        <form onSubmit={handleSubmit} className="pagination-form">
          <input
            type="number"
            min={1}
            max={totalPages}
            step={1}
            value={pageInput}
            onChange={(event) => setPageInput(event.target.value)}
            aria-label="Enter page number"
          />

          <button type="submit" className="pagination-go">
            Go
          </button>
        </form>

        <span>of {totalPages}</span>
      </div>

      <button
        className="pagination-button"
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
