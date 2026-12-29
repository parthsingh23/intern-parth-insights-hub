'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { login } from '../../lib/auth-client';

type LoginFormProps = {
  redirectTo: string;
};

export default function LoginForm({ redirectTo }: LoginFormProps) {
  const router = useRouter();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setIsSubmitting(true);

    try {
      await login(username.trim(), password);

      router.replace(redirectTo);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'We could not complete your sign-in. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="username"
          className="text-xs font-semibold tracking-wide text-(--text-secondary) uppercase"
        >
          Username
        </label>
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          required
          disabled={isSubmitting}
          className="w-full rounded-md border border-(--border-strong) bg-(--surface) px-3.5 py-2.5 text-sm text-(--foreground) transition outline-none focus:border-(--primary) focus:ring-2 focus:ring-(--primary)/15 disabled:cursor-not-allowed disabled:bg-(--surface-subtle) disabled:opacity-70"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="password"
          className="text-xs font-semibold tracking-wide text-(--text-secondary) uppercase"
        >
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          disabled={isSubmitting}
          className="w-full rounded-md border border-(--border-strong) bg-(--surface) px-3.5 py-2.5 text-sm text-(--foreground) transition outline-none focus:border-(--primary) focus:ring-2 focus:ring-(--primary)/15 disabled:cursor-not-allowed disabled:bg-(--surface-subtle) disabled:opacity-70"
        />
      </div>

      {error && (
        <p
          className="rounded-md border border-[#e3b7b0] bg-(--negative-soft) px-3.5 py-2.5 text-sm font-medium text-(--negative)"
          role="alert"
          aria-live="polite"
        >
          {error}
        </p>
      )}

      <button
        className="mt-2 w-full cursor-pointer rounded-md bg-(--primary) px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-(--primary-hover) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary) disabled:cursor-not-allowed disabled:opacity-60"
        type="submit"
        disabled={isSubmitting}
      >
        {isSubmitting ? 'Signing in...' : 'Sign in'}
      </button>
    </form>
  );
}
