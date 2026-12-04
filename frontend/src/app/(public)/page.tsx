import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ListingCard, ListingCardSkeleton } from '@/components/listings/listing-card';
import { SearchForm } from '@/components/listings/search-form';
import { cachedListings, loadCities, orUnavailable } from '@/lib/api/public-data';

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
    text: 'Mobile Money ou carte : les fonds sont bloqués, puis reversés au propriétaire au départ de la location.',
  },
];

const steps = [
  'Choisissez un véhicule et vos dates',
  'Le propriétaire accepte votre demande',
  'Payez par Mobile Money ou carte',
  'Récupérez le véhicule après l’état des lieux',
];

async function HeroSearch() {
  await connection();
  return <SearchForm compact cities={await loadCities()} />;
}

function RecentHeader() {
  return (
    <div className="flex items-end justify-between gap-4">
      <h2 id="recentes" className="text-h2">
        Nouveautés à Cotonou
      </h2>
      <Link href="/recherche?ville=cotonou" className="text-small font-medium text-brand">
        Tout voir
      </Link>
    </div>
  );
}

// Même hauteur que la section chargée : les sections suivantes ne bougent pas à son arrivée.
function RecentFallback() {
  return (
    <section aria-labelledby="recentes" aria-busy="true" className="flex flex-col gap-4">
      <RecentHeader />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ListingCardSkeleton />
        <ListingCardSkeleton />
        <ListingCardSkeleton />
      </ul>
    </section>
  );
}

async function Recent() {
  await connection();
  const result = await orUnavailable(cachedListings({ city: 'cotonou', sort: 'recent' }));
  const listings = result?.data?.data.slice(0, 3) ?? [];
  if (listings.length === 0) return null;
  return (
    <section aria-labelledby="recentes" className="flex flex-col gap-4">
      <RecentHeader />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {listings.map((listing) => (
          <ListingCard key={listing.id} listing={listing} />
        ))}
      </ul>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <section className="flex flex-col gap-6 rounded-xl bg-brand px-5 py-8 text-on-brand sm:px-10 sm:py-12">
        <div className="flex max-w-2xl flex-col gap-3">
          <h1 className="text-h1 sm:text-display">Louez un véhicule en toute confiance au Bénin</h1>
          <p className="text-body-lg opacity-90">
            Avec ou sans chauffeur, auprès de particuliers et d’agences vérifiés.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 rounded-lg bg-surface/20" />}>
          <HeroSearch />
        </Suspense>
      </section>

      <Suspense fallback={<RecentFallback />}>
        <Recent />
      </Suspense>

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
          href="/compte/profil#proprietaire"
          className="rounded-md border border-strong bg-surface px-4 py-2.5 text-small font-medium hover:bg-subtle"
        >
          Mettre mon véhicule en location
        </Link>
      </section>
    </>
  );
}
