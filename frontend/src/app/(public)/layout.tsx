import Link from 'next/link';
import type { ReactNode } from 'react';
import { LegalLinks } from '@/components/site/legal-links';
import { PublicHeader } from '@/components/site/public-header';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-5 py-8 sm:px-8 sm:py-10">
        {children}
      </main>
      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-3 border-t border-default px-5 py-6 sm:px-8">
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-small text-secondary">
          <li>
            <Link href="/compte/profil#proprietaire" className="hover:text-brand hover:underline">
              Mettre mon véhicule en location
            </Link>
          </li>
          <li>
            <Link href="/compte/agences/nouvelle" className="hover:text-brand hover:underline">
              Créer une agence
            </Link>
          </li>
        </ul>
        <LegalLinks />
      </footer>
    </>
  );
}
