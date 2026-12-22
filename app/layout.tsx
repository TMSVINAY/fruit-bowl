import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/manrope';
import '@fontsource-variable/fraunces';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'FRUIT BOWL — Freshness Delivered.',
    template: '%s · FRUIT BOWL',
  },
  description:
    'Premium seasonal fruit bowls delivered Monday to Saturday on weekly and monthly subscriptions. Sundays are never counted.',
  applicationName: 'Fruit Bowl',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#123526',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
