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

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <header className="sticky top-0 z-20 flex min-h-[72px] flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-5 py-3 backdrop-blur-sm md:px-7">
        <Link
          href="/"
          className="flex items-center gap-3 text-slate-900 no-underline"
          aria-label="Emami Insights Analytics Hub"
        >
          <span
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold tracking-tight text-white shadow-xs"
            aria-hidden="true"
          >
            EI
          </span>
          <span className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2.5">
            <span className="text-lg font-extrabold tracking-wider text-slate-900 sm:text-xl">
              EMAMI
            </span>
            <span className="text-[11px] font-semibold tracking-widest text-slate-500 uppercase">
              INSIGHTS ANALYTICS HUB
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-3 sm:gap-4">
          {user ? (
            <>
              <div className="flex flex-col items-end text-right">
                <span className="text-sm font-semibold text-slate-900">
                  {user.full_name}
                </span>
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 capitalize">
                  {user.role.replaceAll('_', ' ')}
                </span>
              </div>

              <button
                type="button"
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                onClick={handleLogout}
              >
                Logout
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
            >
              Login
            </Link>
          )}
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-72px)] flex-col md:flex-row">
        <aside className="w-full shrink-0 border-b border-slate-200 bg-white px-4 py-3 md:w-60 md:border-r md:border-b-0 md:px-4 md:py-6">
          <nav aria-label="Main navigation">
            <ul className="m-0 flex list-none flex-row flex-wrap gap-1.5 p-0 md:flex-col md:gap-1.5">
              {visibleNavigationItems.map((item) => {
                const isActive = pathname === item.href;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`block rounded-lg px-3.5 py-2.5 text-sm transition ${
                        isActive
                          ? 'bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-200/70'
                          : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        <div className="min-w-0 flex-1 p-5 md:p-7">
          {logoutError && (
            <p
              className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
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
