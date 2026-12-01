'use client';

import { usePathname, useRouter } from 'next/navigation';

export default function ClearFilters() {
  const router = useRouter();
  const pathname = usePathname();

  function handleClearFilters() {
    router.push(pathname);
  }

  return (
    <button type="button" onClick={handleClearFilters}>
      Clear filters
    </button>
  );
}
