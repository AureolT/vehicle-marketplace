import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { AccountOverview } from './account-overview';

export const metadata: Metadata = { title: 'Mon compte', robots: { index: false } };

export default function AccountPage() {
  return (
    <>
      <header className="mx-auto w-full max-w-3xl px-5 pt-6 sm:px-8">
        <Link href="/" className="rounded-sm focus-visible:outline-2 focus-visible:outline-focus">
          <Logo className="text-h2" />
        </Link>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:px-8">
        <AccountOverview />
      </main>
    </>
  );
}
