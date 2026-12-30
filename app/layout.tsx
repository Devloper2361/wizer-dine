import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono } from 'next/font/google';
import { PwaRegistrar } from '@/src/components/pwa/PwaRegistrar';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#0F172A',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'ThaliDesk — Multi-Tenant Restaurant Ordering Platform',
  description:
    'White-label multi-tenant restaurant ordering platform for the Indian market with Super Admin, Owner Dashboard, and mobile-first Customer Storefront.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ThaliDesk',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'ThaliDesk — Multi-Tenant Restaurant Ordering Platform',
    description:
      'White-label multi-tenant restaurant ordering platform for the Indian market with Super Admin, Owner Dashboard, and mobile-first Customer Storefront.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ThaliDesk — Multi-Tenant Restaurant Ordering Platform',
    description:
      'White-label multi-tenant restaurant ordering platform for the Indian market with Super Admin, Owner Dashboard, and mobile-first Customer Storefront.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans antialiased bg-[#F8F9FA] text-zinc-900 overflow-x-hidden selection:bg-zinc-900 selection:text-white"
      >
        {children}
        <PwaRegistrar />
      </body>
    </html>
  );
}
