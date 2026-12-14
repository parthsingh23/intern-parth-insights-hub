'use client';

type SalesErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function SalesError({ retry }: SalesErrorProps) {
  return (
    <section
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-900"
    >
      <h2 className="text-base font-semibold">Unable to load sales data</h2>
      <p className="text-sm text-rose-800">
        Something went wrong while retrieving sales records. Check that the API is
        running and try again.
      </p>

      <button
        type="button"
        onClick={retry}
        className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
      >
        Retry
      </button>
    </section>
  );
}
