import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page introuvable',
};

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-4 px-5 py-12 sm:px-8">
      <p className="text-small text-secondary">Erreur 404</p>
      <h1 className="text-h1">Page introuvable</h1>
      <p className="text-body text-secondary">La page demandée n’existe pas ou a été déplacée.</p>
      <Link
        href="/"
        className="w-fit rounded-sm font-medium text-brand underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Retour à l’accueil
      </Link>
    </main>
  );
}
