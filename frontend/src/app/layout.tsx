import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Vehicle Marketplace — Location de véhicules au Bénin',
    template: '%s · Vehicle Marketplace',
  },
  description:
    'Louez un véhicule, avec ou sans chauffeur, auprès de particuliers et d’agences vérifiés au Bénin.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
