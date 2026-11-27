'use client';

import Link from 'next/link';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';

const choices = [
  {
    href: '/',
    title: 'Louer un véhicule',
    text: 'Trouvez une voiture, avec ou sans chauffeur, auprès de loueurs vérifiés.',
  },
  {
    href: '/compte/profil#proprietaire',
    title: 'Mettre mon véhicule en location',
    text: 'Devenez propriétaire sur Dohoun et proposez votre véhicule aux locataires.',
  },
  {
    href: '/compte/agences/nouvelle',
    title: 'Je représente une agence',
    text: 'Créez l’espace de votre agence, gérez-la vous-même ou nommez un gérant.',
  },
];

// Posée seulement après une inscription directe : une inscription commencée depuis une réservation
// ou une invitation renvoie directement à la page d'origine, sans cette question.
export function Welcome() {
  const { user } = useCurrentUser();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Bienvenue, {user.firstName} !</h1>
        <p className="text-body text-secondary">
          Que souhaitez-vous faire ? Vous pourrez toujours changer d’avis plus tard.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-3">
        {choices.map((choice) => (
          <li key={choice.href}>
            <Link
              href={choice.href}
              className={cx(
                'flex h-full flex-col gap-2 rounded-lg border border-default bg-surface p-5',
                'hover:border-strong hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus',
              )}
            >
              <span className="text-h3">{choice.title}</span>
              <span className="text-small text-secondary">{choice.text}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href="/compte"
        className="w-fit text-small font-medium text-brand underline underline-offset-4"
      >
        Plus tard, aller à mon compte
      </Link>
    </div>
  );
}
