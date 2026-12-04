import type { Metadata } from 'next';
import Link from 'next/link';
import { type ReactNode, Suspense } from 'react';
import { Logo } from '@/components/brand/logo';
import { LegalLinks } from '@/components/site/legal-links';
import { CurrentUserProvider } from '@/lib/current-user';
import { AccountNav } from './account-nav';

export const metadata: Metadata = {
  title: { template: '%s · Mon compte · Dohoun', default: 'Mon compte' },
  robots: { index: false },
};

const container = 'mx-auto w-full max-w-3xl px-5 sm:px-8';

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className={`${container} pt-6`}>
        <Link
          href="/"
          className="block w-fit rounded-sm focus-visible:outline-2 focus-visible:outline-focus"
        >
          <Logo className="text-h2" />
        </Link>
      </header>
      <div className={`${container} flex flex-1 flex-col gap-8 py-4`}>
        <Suspense fallback={<p className="text-body text-secondary">Chargement…</p>}>
          <CurrentUserProvider>
            <AccountNav />
            <main className="flex-1">{children}</main>
          </CurrentUserProvider>
        </Suspense>
      </div>
      <footer className={`${container} flex flex-col gap-3 border-t border-default py-6`}>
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
