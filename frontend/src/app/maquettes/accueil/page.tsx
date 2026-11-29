import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicFrame } from '../_components/frames';
import { Icon, type IconName } from '../_components/icons';
import { SearchForm } from '../_components/search-form';
import { VehicleCard } from '../_components/vehicle-card';
import { vehicles } from '../_components/data';

export const metadata: Metadata = { title: 'Accueil' };

const engagements: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'user',
    title: 'Identités vérifiées',
    text: 'Chaque propriétaire et chaque locataire fait vérifier sa pièce d’identité.',
  },
  {
    icon: 'document',
    title: 'Véhicules contrôlés',
    text: 'Carte grise, assurance et visite technique vérifiées avant publication.',
  },
  {
    icon: 'wallet',
    title: 'Paiement sécurisé',
    text: 'Mobile Money ou carte : l’argent n’est versé qu’au départ de la location.',
  },
  {
    icon: 'camera',
    title: 'État des lieux photo',
    text: 'Photos horodatées au départ et au retour, signées par les deux parties.',
  },
];

const steps = [
  'Choisissez un véhicule et vos dates',
  'Le propriétaire accepte votre demande',
  'Payez par Mobile Money ou carte',
  'Récupérez le véhicule après l’état des lieux',
];

export default function HomeMockup() {
  return (
    <PublicFrame wide>
      <section className="flex flex-col gap-6 rounded-xl bg-brand px-5 py-8 text-on-brand sm:px-10 sm:py-12">
        <div className="flex max-w-2xl flex-col gap-3">
          <h1 className="text-h1 sm:text-display">Louez un véhicule en toute confiance au Bénin</h1>
          <p className="text-body-lg opacity-90">
            Avec ou sans chauffeur, auprès de particuliers et d’agences vérifiés.
          </p>
        </div>
        <div className="text-primary">
          <SearchForm compact />
        </div>
      </section>

      <section aria-labelledby="populaires" className="flex flex-col gap-4">
        <div className="flex items-end justify-between gap-4">
          <h2 id="populaires" className="text-h2">
            Populaires à Cotonou
          </h2>
          <Link href="/maquettes/recherche" className="text-small font-medium text-brand">
            Tout voir
          </Link>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.slice(0, 3).map((vehicle, index) => (
            <VehicleCard key={vehicle.id} vehicle={vehicle} index={index} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="confiance" className="flex flex-col gap-4">
        <h2 id="confiance" className="text-h2">
          La confiance avant tout
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {engagements.map(({ icon, title, text }) => (
            <li
              key={title}
              className="flex flex-col gap-2 rounded-lg border border-default bg-surface p-5"
            >
              <span className="flex size-10 items-center justify-center rounded-md bg-brand-subtle text-brand">
                <Icon name={icon} />
              </span>
              <h3 className="text-h3">{title}</h3>
              <p className="text-small text-secondary">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="comment" className="flex flex-col gap-4">
        <h2 id="comment" className="text-h2">
          Comment ça marche
        </h2>
        <ol className="grid gap-4 sm:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step} className="flex items-start gap-3 sm:flex-col">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-small font-semibold text-on-accent">
                {index + 1}
              </span>
              <span className="text-body">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col items-start gap-3 rounded-xl bg-accent-subtle p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-h3">Votre véhicule dort au garage ?</h2>
          <p className="text-small text-secondary">
            Mettez-le en location : identité vérifiée, paiement garanti, état des lieux photo.
          </p>
        </div>
        <Link
          href="/maquettes/espace/tableau-de-bord"
          className="rounded-md border border-strong bg-surface px-4 py-2.5 text-small font-medium hover:bg-subtle"
        >
          Mettre mon véhicule en location
        </Link>
      </section>
    </PublicFrame>
  );
}
