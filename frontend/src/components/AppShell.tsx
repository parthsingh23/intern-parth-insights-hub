'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

type AppShellProps = {
  children: ReactNode;
};

const navigationItems = [
  { label: 'Home', href: '/' },
  { label: 'Dashboard', href: '/dashboard' },
  { label: 'Sales', href: '/sales' },
];

export default function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();

  return (
    <div className="app-shell">
      <header>
        <div className="brand">
          <span className="brand-name">EMAMI </span>
          <span className="brand-subtitle">INSIGHTS ANALYTICS HUB</span>
        </div>
      </header>

      <div className="app-body">
        <aside>
          <nav aria-label="Main navigation">
            <ul>
              {navigationItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={pathname === item.href ? 'active' : ''}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}

              <li>
                <span>Login</span>
              </li>
            </ul>
          </nav>
        </aside>

        <div className="main-content">{children}</div>
      </div>
    </div>
  );
}
