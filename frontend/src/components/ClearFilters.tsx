'use client';

import { usePathname, useRouter } from 'next/navigation';

export default function ClearFilters() {
  const router = useRouter();
  const pathname = usePathname();

  function handleClearFilters() {
    router.push(pathname);
  }

  return (
    <button
      type="button"
      onClick={handleClearFilters}
      className="cursor-pointer rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]"
    >
      Clear filters
    </button>
  );
}
