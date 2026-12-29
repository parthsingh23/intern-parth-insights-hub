'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import type { AuthenticatedUser } from '../lib/auth-types';
import { logout } from '../lib/auth-client';

type AppShellProps = {
  children: ReactNode;
  user: AuthenticatedUser | null;
};

type NavigationItem = {
  label: string;
  href: string;
  permission?: keyof AuthenticatedUser['permissions'];
};

const navigationItems: NavigationItem[] = [
  { label: 'Home', href: '/' },
  {
    label: 'Dashboard',
    href: '/dashboard',
    permission: 'view_dashboard',
  },
  {
    label: 'Sales',
    href: '/sales',
    permission: 'view_sales',
  },
  {
    label: 'AI Chat',
    href: '/chat',
    permission: 'use_ai_chat',
  },
];

export default function AppShell({ children, user }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState('');

  async function handleLogout() {
    setLogoutError('');

    try {
      await logout();
      try {
        for (const key of Object.keys(window.sessionStorage)) {
          if (key.startsWith('emami-chat-history:')) {
            window.sessionStorage.removeItem(key);
          }
        }
      } catch {
        // Ignore unavailable sessionStorage
      }
      router.replace('/login');
      router.refresh();
    } catch {
      setLogoutError('Unable to log out. Please try again.');
    }
  }

  if (pathname === '/login') {
    return <>{children}</>;
  }

  const visibleNavigationItems = navigationItems.filter((item) => {
    if (!item.permission) {
      return true;
    }

    return user?.permissions[item.permission] === true;
  });

  const scopeSummary =
    user && (user.region_scope || user.brand_scope)
      ? [user.region_scope, user.brand_scope].filter(Boolean).join(' · ')
      : user
        ? 'All Regions · All Brands'
        : null;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <header className="sticky top-0 z-20 flex min-h-[68px] flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)] px-5 py-3 md:px-7">
        <Link
          href="/"
          className="flex items-center gap-3 text-[var(--foreground)] no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          aria-label="Emami Insights Analytics Hub"
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--primary)] text-xs font-semibold tracking-wider text-[#f4f0e7]"
            aria-hidden="true"
          >
            EI
          </span>
          <span className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2.5">
            <span className="font-editorial text-xl font-semibold tracking-tight text-[var(--primary)]">
              Emami
            </span>
            <span className="text-[11px] font-medium tracking-[0.14em] text-[var(--text-secondary)] uppercase">
              Insights Analytics Hub
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-3 sm:gap-4">
          {user ? (
            <>
              <div className="flex flex-col items-end text-right">
                <span className="text-sm font-semibold text-[var(--foreground)]">
                  {user.full_name}
                </span>
                <div className="flex items-center gap-2">
                  {scopeSummary && (
                    <span className="hidden text-[11px] text-[var(--text-secondary)] sm:inline">
                      {scopeSummary}
                    </span>
                  )}
                  <span className="inline-flex items-center rounded border border-[var(--border)] bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--primary)] uppercase">
                    {user.role.replaceAll('_', ' ')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                className="cursor-pointer rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                onClick={handleLogout}
              >
                Logout
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-md bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
            >
              Login
            </Link>
          )}
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-68px)] flex-col md:flex-row">
        <aside className="w-full shrink-0 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 md:w-56 md:border-r md:border-b-0 md:px-3 md:py-6">
          <nav aria-label="Main navigation">
            <ul className="m-0 flex list-none flex-row flex-wrap gap-1.5 p-0 md:flex-col md:gap-1">
              {visibleNavigationItems.map((item) => {
                const isActive = pathname === item.href;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={isActive ? 'page' : undefined}
                      className={`block rounded-md border-l-2 px-3.5 py-2.5 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${
                        isActive
                          ? 'border-[var(--primary)] bg-[var(--primary-soft)] font-semibold text-[var(--primary)]'
                          : 'border-transparent font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {scopeSummary && (
            <div className="mt-6 hidden border-t border-[var(--border)] px-3 pt-4 md:block">
              <p className="text-[10px] font-semibold tracking-[0.12em] text-[var(--text-muted)] uppercase">
                Data Scope
              </p>
              <p className="mt-1 text-xs leading-relaxed font-medium text-[var(--foreground)]">
                {scopeSummary}
              </p>
            </div>
          )}
        </aside>

        <div className="min-w-0 flex-1 p-5 md:p-7">
          {logoutError && (
            <p
              className="mb-4 rounded-md border border-[#e3b7b0] bg-[var(--negative-soft)] px-4 py-3 text-sm font-medium text-[var(--negative)]"
              role="alert"
            >
              {logoutError}
            </p>
          )}

          {children}
        </div>
      </div>
    </div>
  );
}
