import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import StoreProvider from '@/store/StoreProvider';
import ServiceWorkerRegister from '@/components/common/ServiceWorkerRegister';
import GlobalKeyboardShortcuts from '@/components/common/GlobalKeyboardShortcuts';
import OfflineRedirectOverlay from '@/components/common/OfflineRedirectOverlay';

export const dynamic = 'force-dynamic';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-plus-jakarta-sans',
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'Molty Foam ERP — Retail & Wholesale Management System',
  description: 'Enterprise resource planning and multi-branch intelligence dashboard for Molty Foam Pakistan.',
  manifest: '/manifest.json',
  icons: {
    icon: '/favicon.ico',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-canvas text-gray-900 font-sans">
        <StoreProvider>
          <ServiceWorkerRegister />
          <GlobalKeyboardShortcuts />
          <OfflineRedirectOverlay />
          {children}
        </StoreProvider>
      </body>
    </html>
  );
}

