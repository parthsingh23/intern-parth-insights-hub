import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import AppShell from '../components/AppShell';
import './globals.css';

type RootLayoutProps = {
  children: ReactNode;
};

export const metadata: Metadata = {
  title: 'Insights Analytics Hub',
  description:
    'Explore and filter secondary sales data across regions, brands, and channels.',
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
