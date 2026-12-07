import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';

import AppShell from '../components/AppShell';
import { getCurrentUser } from '../lib/auth';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

type RootLayoutProps = {
  children: ReactNode;
};

export const metadata: Metadata = {
  title: 'Insights Analytics Hub',
  description:
    'Explore and filter secondary sales data across regions, brands, and channels.',
};

export default async function RootLayout({ children }: RootLayoutProps) {
  const user = await getCurrentUser();

  return (
    <html lang="en" className={inter.variable}>
      <body className={inter.className}>
        <AppShell user={user}>{children}</AppShell>
      </body>
    </html>
  );
}
