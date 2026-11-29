import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: { template: '%s · Maquette · Dohoun', default: 'Maquettes' },
  robots: { index: false, follow: false },
};

export default function MockupsLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === 'production') notFound();

  return (
    <>
      <div className="flex items-center justify-center gap-3 bg-[var(--neutral-900)] px-4 py-1.5 text-caption text-on-brand">
        <span>Maquette · données fictives</span>
        <Link href="/maquettes" className="underline underline-offset-2">
          Toutes les maquettes
        </Link>
      </div>
      {children}
    </>
  );
}
