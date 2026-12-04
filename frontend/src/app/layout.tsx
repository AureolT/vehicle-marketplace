import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { BetaBanner } from '@/components/site/beta-banner';
import { FlashFromUrl } from '@/components/ui/flash-from-url';
import { ToastProvider } from '@/components/ui/toast';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Dohoun — Location de véhicules au Bénin',
    template: '%s · Dohoun',
  },
  description:
    'Louez un véhicule, avec ou sans chauffeur, auprès de particuliers et d’agences vérifiés au Bénin.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0f5d4a',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <Suspense>
          <BetaBanner />
        </Suspense>
        <ToastProvider>
          {children}
          <Suspense>
            <FlashFromUrl />
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
