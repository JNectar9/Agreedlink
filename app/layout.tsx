import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL('https://agreedlink.vercel.app'),
  title: { default: 'AgreedLink - Approve the work. Agree on the changes.', template: '%s | AgreedLink' },
  description:
    'AgreedLink helps freelancers and small businesses get client approval in writing — recorded with a name and timestamp — track requested changes, and keep the updated price and deadline in one place before extra work begins. Created by JNectar.',
  openGraph: {
    title: 'AgreedLink - Approve the work. Agree on the changes.',
    description:
      'Send one link. Get client approval recorded with a timestamp. Keep a clear, locked history of agreed work and changes.',
    url: 'https://agreedlink.vercel.app',
    siteName: 'AgreedLink',
    type: 'website'
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AgreedLink - Approve the work. Agree on the changes.',
    description:
      'Send one link. Get client approval recorded with a timestamp. Keep a clear, locked history of agreed work and changes.'
  }
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#071A3D' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint, so there is no light flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
