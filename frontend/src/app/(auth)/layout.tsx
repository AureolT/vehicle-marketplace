import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { LegalLinks } from '@/components/site/legal-links';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center px-5 py-8 sm:justify-center sm:py-12">
      <Link
        href="/"
        className="mb-8 rounded-sm focus-visible:outline-2 focus-visible:outline-focus"
      >
        <Logo className="text-h2" />
      </Link>
      <main className="w-full max-w-md rounded-xl border border-default bg-surface p-6 sm:p-8">
        {children}
      </main>
      <footer className="mt-6">
        <LegalLinks />
      </footer>
    </div>
  );
}
