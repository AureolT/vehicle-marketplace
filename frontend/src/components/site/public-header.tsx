import Link from 'next/link';
import { Logo } from '@/components/brand/logo';

export function PublicHeader() {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-6 sm:px-8">
      <Link
        href="/"
        className="block w-fit rounded-sm focus-visible:outline-2 focus-visible:outline-focus"
      >
        <Logo className="text-h2" />
      </Link>
      <nav aria-label="Site" className="flex items-center gap-4 text-small font-medium">
        <Link href="/recherche" className="text-brand underline-offset-4 hover:underline">
          Rechercher
        </Link>
        <Link href="/compte" className="text-brand underline-offset-4 hover:underline">
          Mon compte
        </Link>
        <Link
          href="/inscription"
          className="rounded-md bg-brand px-4 py-2 text-on-brand hover:bg-brand-hover max-sm:hidden"
        >
          Créer un compte
        </Link>
      </nav>
    </header>
  );
}
