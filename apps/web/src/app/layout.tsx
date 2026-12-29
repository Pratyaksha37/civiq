import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import '@fontsource-variable/public-sans';
import '@fontsource-variable/manrope';
import './globals.css';
import './design-system.css';
import { siteUrl } from '@/lib/site';

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: 'Civiq | Report local issues and see them fixed',
    template: '%s | Civiq',
  },
  description:
    'Report potholes, broken streetlights, waste and other local issues. Follow every step of the repair and confirm the fix yourself.',
  applicationName: 'Civiq',
  openGraph: {
    type: 'website',
    siteName: 'Civiq',
    locale: 'en',
  },
  twitter: { card: 'summary' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fdf8f2' },
    { media: '(prefers-color-scheme: dark)', color: '#17110e' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // The pre-paint script adds a class to <html>, which React would otherwise
    // report as a hydration mismatch.
    <html lang="en" suppressHydrationWarning>
      <body>
        {/*
          Lets CSS hide animated elements before first paint, only for users
          who allow motion. CSS reveals them after 2.5s if scripts never run.
        */}
        <Script id="motion-preference" strategy="beforeInteractive">
          {
            "try{if(matchMedia('(prefers-reduced-motion: no-preference)').matches)document.documentElement.classList.add('motion')}catch(e){}"
          }
        </Script>
        {children}
      </body>
    </html>
  );
}
