import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page introuvable',
};

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-4 px-5 py-12 sm:px-8">
      <p className="text-sm opacity-60">Erreur 404</p>
      <h1 className="text-3xl font-semibold tracking-tight">Page introuvable</h1>
      <p className="opacity-80">La page demandée n’existe pas ou a été déplacée.</p>
      <Link href="/" className="w-fit font-medium underline underline-offset-4">
        Retour à l’accueil
      </Link>
    </main>
  );
}
