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
      className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
    >
      Clear filters
    </button>
  );
}
