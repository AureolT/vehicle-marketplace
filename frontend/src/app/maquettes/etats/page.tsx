import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import { PageHeading, PublicFrame } from '../_components/frames';
import { Icon, type IconName } from '../_components/icons';

export const metadata: Metadata = { title: 'États vides et erreurs' };

function EmptyState({
  context,
  icon,
  tone = 'neutral',
  title,
  text,
  children,
}: {
  context: string;
  icon: IconName;
  tone?: 'neutral' | 'danger' | 'accent';
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3">
      <span className="text-caption text-secondary">{context}</span>
      <div className="flex flex-1 flex-col items-center gap-3 rounded-lg border border-default bg-surface px-5 py-8 text-center">
        <span
          className={cx(
            'flex size-12 items-center justify-center rounded-full',
            tone === 'neutral' && 'bg-subtle text-secondary',
            tone === 'danger' && 'bg-danger-subtle text-danger',
            tone === 'accent' && 'bg-accent-subtle text-primary',
          )}
        >
          <Icon name={icon} className="size-6" />
        </span>
        <h2 className="text-h3">{title}</h2>
        <p className="max-w-xs text-small text-secondary">{text}</p>
        {children && <div className="flex flex-wrap justify-center gap-2 pt-1">{children}</div>}
      </div>
    </li>
  );
}

const chip =
  'rounded-full border border-strong bg-surface px-3 py-1.5 text-small font-medium hover:bg-subtle';

export default function StatesMockup() {
  return (
    <PublicFrame wide>
      <PageHeading
        title="États vides et erreurs"
        intro="Chaque écran dit ce qui se passe et propose une action utile, jamais une page blanche."
      />
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <EmptyState
          context="Recherche sans résultat"
          icon="search"
          title="Aucun véhicule libre à Ouidah du 24 au 26 décembre"
          text="Les fêtes sont très demandées. Essayez d’autres dates ou une ville proche."
        >
          <Link href="/maquettes/recherche" className={chip}>
            Abomey-Calavi (6)
          </Link>
          <Link href="/maquettes/recherche" className={chip}>
            Cotonou (24)
          </Link>
          <Link href="/maquettes/recherche" className={chip}>
            Retirer les filtres
          </Link>
        </EmptyState>

        <EmptyState
          context="Mes réservations, nouveau compte"
          icon="calendar"
          title="Aucune réservation pour l’instant"
          text="Trouvez un véhicule vérifié, avec ou sans chauffeur, et réservez en quelques minutes."
        >
          <Link href="/maquettes/accueil" className={buttonClasses({ size: 'sm' })}>
            Chercher un véhicule
          </Link>
        </EmptyState>

        <EmptyState
          context="Fiche véhicule, dates prises entre-temps"
          icon="clock"
          tone="accent"
          title="Ces dates viennent d’être réservées"
          text="Un autre locataire a confirmé avant vous. Choisissez d’autres dates ou un véhicule semblable."
        >
          <Link href="/maquettes/vehicule" className={buttonClasses({ size: 'sm' })}>
            Changer les dates
          </Link>
          <Link
            href="/maquettes/reservation/refusee"
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            Véhicules semblables
          </Link>
        </EmptyState>

        <EmptyState
          context="Hors connexion"
          icon="alert"
          title="Pas de connexion Internet"
          text="Vos photos d’état des lieux sont gardées sur le téléphone et seront envoyées dès le retour du réseau."
        >
          <button type="button" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Réessayer
          </button>
        </EmptyState>

        <EmptyState
          context="Erreur du serveur"
          icon="alert"
          tone="danger"
          title="Un problème est survenu de notre côté"
          text="Rien n’a été perdu ni débité. Réessayez dans un instant ; si cela continue, écrivez-nous."
        >
          <button type="button" className={buttonClasses({ size: 'sm' })}>
            Réessayer
          </button>
          <Link href="/maquettes/aide" className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
            Contacter l’aide
          </Link>
        </EmptyState>

        <EmptyState
          context="Lien d’invitation expiré"
          icon="message"
          title="Cette invitation n’est plus valable"
          text="Elle a expiré ou a été annulée. Demandez à l’agence de vous en envoyer une nouvelle."
        >
          <Link
            href="/maquettes/accueil"
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            Aller à l’accueil
          </Link>
        </EmptyState>

        <EmptyState
          context="Espace propriétaire, aucune demande"
          icon="car"
          title="Pas encore de demande"
          text="Des photos nettes et un calendrier à jour aident les locataires à choisir votre véhicule."
        >
          <Link
            href="/compte/vehicules"
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            Améliorer mon annonce
          </Link>
        </EmptyState>

        <EmptyState
          context="Notifications"
          icon="check"
          title="Vous êtes à jour"
          text="Les nouvelles demandes, paiements et rappels de documents apparaîtront ici."
        />

        <EmptyState
          context="Page introuvable"
          icon="pin"
          title="Cette page n’existe pas ou plus"
          text="L’annonce a peut-être été retirée par son propriétaire."
        >
          <Link href="/maquettes/recherche" className={buttonClasses({ size: 'sm' })}>
            Voir les véhicules disponibles
          </Link>
        </EmptyState>
      </ul>
    </PublicFrame>
  );
}
