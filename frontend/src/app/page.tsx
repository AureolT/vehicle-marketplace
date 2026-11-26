import Link from 'next/link';
import { Logo } from '@/components/brand/logo';

const engagements = [
  {
    title: 'Identités vérifiées',
    text: 'Chaque propriétaire et chaque locataire fait vérifier sa pièce d’identité.',
  },
  {
    title: 'Véhicules contrôlés',
    text: 'Carte grise, assurance et visite technique sont vérifiées avant publication.',
  },
  {
    title: 'Paiement sécurisé',
    text: 'Mobile Money ou carte : les fonds sont bloqués, puis reversés au propriétaire après la location.',
  },
];

export default function HomePage() {
  return (
    <>
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-5 pt-6 sm:px-8">
        <Logo className="text-h2" />
        <nav aria-label="Compte" className="flex items-center gap-4 text-small font-medium">
          <Link href="/connexion" className="text-brand underline-offset-4 hover:underline">
            Se connecter
          </Link>
          <Link
            href="/inscription"
            className="rounded-md bg-brand px-4 py-2 text-on-brand hover:bg-brand-hover"
          >
            Créer un compte
          </Link>
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-10 sm:px-8 sm:py-16">
        <section className="flex flex-col gap-4">
          <p className="w-fit rounded-full bg-accent-subtle px-3 py-1 text-caption text-primary">
            Bientôt disponible
          </p>
          <h1 className="text-h1 sm:text-display">Louez un véhicule en toute confiance au Bénin</h1>
          <p className="text-body-lg text-secondary">
            Avec ou sans chauffeur, auprès de particuliers et d’agences vérifiés.
          </p>
        </section>

        <section aria-labelledby="engagements" className="flex flex-col gap-4">
          <h2 id="engagements" className="text-h2">
            Nos engagements
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {engagements.map(({ title, text }) => (
              <li key={title} className="rounded-lg border border-default bg-surface p-5">
                <h3 className="text-h3 text-brand">{title}</h3>
                <p className="mt-2 text-small text-secondary">{text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
