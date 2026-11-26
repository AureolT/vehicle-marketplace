import type { Metadata } from 'next';
import Link from 'next/link';
import { type ReactNode, Suspense } from 'react';
import { Logo } from '@/components/brand/logo';
import { CurrentUserProvider } from '@/lib/current-user';
import { AccountNav, AccountNavLinks } from './account-nav';

export const metadata: Metadata = {
  title: { template: '%s · Mon compte · Dohoun', default: 'Mon compte' },
  robots: { index: false },
};

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-5 pt-6 sm:px-8">
        <Link
          href="/"
          className="w-fit rounded-sm focus-visible:outline-2 focus-visible:outline-focus"
        >
          <Logo className="text-h2" />
        </Link>
        <Suspense fallback={<AccountNavLinks pathname={null} />}>
          <AccountNav />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8 sm:px-8">
        <Suspense fallback={<p className="text-body text-secondary">Chargement…</p>}>
          <CurrentUserProvider>{children}</CurrentUserProvider>
        </Suspense>
      </main>
    </>
  );
}
