'use client';

type SalesErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function SalesError({ retry }: SalesErrorProps) {
  return (
    <section
      role="alert"
      className="flex flex-col items-start gap-3 rounded-lg border border-[#e3b7b0] bg-[var(--negative-soft)] p-6 text-[var(--negative)]"
    >
      <h2 className="text-base font-semibold">Unable to load sales data</h2>
      <p className="text-sm text-[var(--foreground)]">
        Something went wrong while retrieving sales records. Check that the API is
        running and try again.
      </p>

      <button
        type="button"
        onClick={retry}
        className="cursor-pointer rounded-md bg-[var(--negative)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
      >
        Retry
      </button>
    </section>
  );
}
