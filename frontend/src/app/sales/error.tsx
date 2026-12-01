'use client';

type SalesErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function SalesError({ retry }: SalesErrorProps) {
  return (
    <section role="alert" className="error-state">
      <h2>Unable to load sales data</h2>
      <p>
        Something went wrong while retrieving sales records. Check that the API is
        running and try again.
      </p>

      <button type="button" onClick={retry}>
        Retry
      </button>
    </section>
  );
}
