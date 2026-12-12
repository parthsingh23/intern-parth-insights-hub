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
    <div className="app-shell">
      <header className="app-header">
        <Link href="/" className="brand" aria-label="Emami Insights Analytics Hub">
          <span className="brand-name">EMAMI</span>
          <span className="brand-subtitle">INSIGHTS ANALYTICS HUB</span>
        </Link>

        <div className="app-header-user">
          {user ? (
            <>
              <div className="app-user-details">
                <span className="app-user-name">{user.full_name}</span>
                <span className="app-user-role">{user.role.replaceAll('_', ' ')}</span>
              </div>

              <button
                type="button"
                className="app-logout-button"
                onClick={handleLogout}
              >
                Logout
              </button>
            </>
          ) : (
            <Link href="/login" className="app-login-link">
              Login
            </Link>
          )}
        </div>
      </header>

      <div className="app-body">
        <aside>
          <nav aria-label="Main navigation">
            <ul>
              {visibleNavigationItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={pathname === item.href ? 'active' : ''}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className="main-content">
          {logoutError && (
            <p className="app-auth-error" role="alert">
              {logoutError}
            </p>
          )}

          {children}
        </div>
      </div>
    </div>
  );
}
