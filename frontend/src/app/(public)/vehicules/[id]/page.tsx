import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ReviewList } from '@/components/reviews/review-list';
import { RatingBadge } from '@/components/reviews/stars';
import { buttonClasses } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { cachedAvailability, cachedListing, orUnavailable } from '@/lib/api/public-data';
import type { ListingDetail } from '@/lib/api/server';
import { reservationHref } from '@/lib/bookings';
import { dayLabel, todayIso } from '@/lib/calendar';
import type { RawParams } from '@/lib/listing-search';
import { profileHref } from '@/lib/reviews';
import {
  categoryLabels,
  driverOptionLabels,
  formatFcfa,
  fuelLabels,
  photoViewLabels,
  transmissionLabels,
} from '@/lib/vehicles';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function loadListing(
  id: string,
  query: { startsOn?: string; endsOn?: string; withDriver?: 'true' | 'false' } = {},
) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { listing: null, problem: null };
  const result = await orUnavailable(cachedListing(id, query));
  if (result?.data) return { listing: result.data, problem: null };
  const error = result?.error;
  if (error?.statusCode === 400 && (query.startsOn || query.endsOn)) {
    const message = Array.isArray(error.message) ? error.message[0] : error.message;
    return { listing: null, problem: message?.replace(/^\w+: /, '') ?? null };
  }
  return { listing: null, problem: null };
}

export async function generateMetadata({
  params,
}: PageProps<'/vehicules/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const { listing } = await loadListing(id);
  if (!listing) return { title: 'Annonce introuvable' };
  return {
    title: `${listing.make} ${listing.model} ${listing.year} à ${listing.city.name}`,
    description: `${categoryLabels[listing.category]}, ${listing.seats} places, à partir de ${formatFcfa(listing.dailyPrice)} par jour à ${listing.district}, ${listing.city.name}.`,
  };
}

function Gallery({ listing }: { listing: ListingDetail }) {
  const [main, ...others] = listing.photos;
  if (!main) return <div aria-hidden="true" className="aspect-[16/9] rounded-lg bg-subtle" />;
  const title = `${listing.make} ${listing.model}`;
  return (
    <div className="flex flex-col gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- photo servie et mise en cache par l'API */}
      <img
        src={main.url}
        alt={`${title} — ${photoViewLabels[main.view]}`}
        fetchPriority="high"
        className="aspect-[16/9] w-full rounded-lg bg-subtle object-cover"
      />
      {others.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto">
          {others.map((photo) => (
            <li key={photo.url} className="shrink-0">
              <a
                href={photo.url}
                className="block rounded-md focus-visible:outline-2 focus-visible:outline-focus"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- miniature mise en cache par l'API */}
                <img
                  src={photo.thumbnailUrl}
                  alt={`${title} — ${photoViewLabels[photo.view]}`}
                  loading="lazy"
                  className="h-20 w-28 rounded-md bg-subtle object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function Unavailable({ id }: { id: string }) {
  const data = (await orUnavailable(cachedAvailability(id)))?.data;
  if (!data || data.unavailable.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-h3">Dates déjà prises</h2>
      <ul className="flex flex-col gap-1 text-small text-secondary">
        {data.unavailable.map((period) => (
          <li key={period.startsOn}>
            {period.startsOn === period.endsOn
              ? dayLabel(period.startsOn)
              : `Du ${dayLabel(period.startsOn)} au ${dayLabel(period.endsOn)}`}
          </li>
        ))}
      </ul>
    </section>
  );
}

function BookingBox({
  listing,
  dates,
  withDriver,
  problem,
}: {
  listing: ListingDetail;
  dates?: { startsOn: string; endsOn: string };
  withDriver: boolean;
  problem: string | null;
}) {
  const today = todayIso();
  const quote = listing.quote;
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-default bg-surface p-5 lg:sticky lg:top-6">
      <p>
        <span className="text-h2">{formatFcfa(listing.dailyPrice)}</span>
        <span className="text-secondary"> / jour</span>
      </p>
      <form method="get" className="flex flex-col gap-3" aria-label="Choisir mes dates">
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Début"
            name="debut"
            type="date"
            min={today}
            defaultValue={dates?.startsOn}
          />
          <TextField label="Fin" name="fin" type="date" min={today} defaultValue={dates?.endsOn} />
        </div>
        {listing.driverOption === 'BOTH' && (
          <label className="flex items-center gap-2 text-small">
            <input
              type="checkbox"
              name="chauffeur"
              value="avec"
              defaultChecked={withDriver}
              className="size-4 accent-[var(--color-bg-brand)]"
            />
            Avec chauffeur (+ {formatFcfa(listing.driverDailyPrice ?? 0)} par jour)
          </label>
        )}
        <p className="text-caption text-secondary">
          De {listing.minRentalDays} à {listing.maxRentalDays} jours
          {listing.noticeDays > 0
            ? ` · à réserver au moins ${listing.noticeDays} jour${listing.noticeDays > 1 ? 's' : ''} à l’avance`
            : ''}
        </p>
        <button type="submit" className={buttonClasses({ variant: 'secondary', fullWidth: true })}>
          Calculer le prix
        </button>
      </form>
      {problem && <FormAlert>{problem.charAt(0).toUpperCase() + problem.slice(1)}.</FormAlert>}
      {quote && (
        <dl className="flex flex-col gap-1 border-t border-default pt-3 text-small">
          <div className="flex justify-between gap-2">
            <dt>
              {formatFcfa(listing.dailyPrice)} × {quote.days} jour{quote.days > 1 ? 's' : ''}
            </dt>
            <dd>{formatFcfa(quote.rentalAmount)}</dd>
          </div>
          {quote.discountAmount > 0 && (
            <div className="flex justify-between gap-2 text-success">
              <dt>Réduction ({quote.discountPercent} %)</dt>
              <dd>− {formatFcfa(quote.discountAmount)}</dd>
            </div>
          )}
          {quote.driverAmount > 0 && (
            <div className="flex justify-between gap-2">
              <dt>Chauffeur</dt>
              <dd>{formatFcfa(quote.driverAmount)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2 border-t border-default pt-2 text-body font-semibold">
            <dt>Prix de la location</dt>
            <dd>{formatFcfa(quote.totalAmount)}</dd>
          </div>
        </dl>
      )}
      <p className="text-caption text-secondary">
        Caution de {formatFcfa(listing.depositAmount)} en plus, restituée après le retour du
        véhicule.
      </p>
      {quote && dates && listing.available === false && (
        <FormAlert>Ce véhicule n’est pas libre sur ces dates. Choisissez-en d’autres.</FormAlert>
      )}
      {quote && dates && listing.available !== false ? (
        <Link
          href={reservationHref(listing.id, { ...dates, withDriver: quote.withDriver })}
          className={buttonClasses({ fullWidth: true })}
        >
          Demander à réserver
        </Link>
      ) : (
        <button type="button" disabled className={buttonClasses({ fullWidth: true })}>
          Demander à réserver
        </button>
      )}
      <p className="text-center text-caption text-secondary">
        {quote
          ? 'Aucun paiement avant l’accord du propriétaire. Annulation gratuite jusqu’à 48 h avant le départ.'
          : 'Choisissez vos dates pour calculer le prix et réserver.'}
      </p>
    </div>
  );
}

async function Listing({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawParams>;
}) {
  // Rendu à chaque requête : les données viennent d'un cache court, les dates du jour sont calculées ici.
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const startsOn = first(query.debut);
  const endsOn = first(query.fin);
  const dates =
    startsOn && endsOn && DAY.test(startsOn) && DAY.test(endsOn) ? { startsOn, endsOn } : undefined;
  const withDriver = first(query.chauffeur) === 'avec';

  const loaded = await loadListing(id, {
    ...(dates ?? {}),
    ...(withDriver ? { withDriver: 'true' as const } : {}),
  });
  const { problem } = loaded;
  // Dates refusées (préavis, durées) : la fiche reste affichée, avec l’explication dans l’encadré du prix.
  const listing = loaded.listing ?? (problem ? (await loadListing(id)).listing : null);
  if (!listing) notFound();

  const specs = [
    `${listing.seats} places`,
    transmissionLabels[listing.transmission],
    fuelLabels[listing.fuel],
    listing.airConditioning ? 'Climatisation' : 'Sans climatisation',
    driverOptionLabels[listing.driverOption],
  ];
  const conditions = [
    listing.dailyMileageLimitKm
      ? `${listing.dailyMileageLimitKm} km inclus par jour`
      : 'Kilométrage illimité',
    'Carburant à la charge du locataire',
    `Location de ${listing.minRentalDays} à ${listing.maxRentalDays} jours`,
    ...(listing.weeklyDiscountPercent
      ? [`${listing.weeklyDiscountPercent} % de réduction à partir de 7 jours`]
      : []),
    ...(listing.monthlyDiscountPercent
      ? [`${listing.monthlyDiscountPercent} % de réduction à partir de 28 jours`]
      : []),
  ];

  return (
    <>
      <Link
        href="/recherche"
        className="w-fit text-small font-medium text-brand underline underline-offset-4"
      >
        Retour à la recherche
      </Link>
      <Gallery listing={listing} />
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <p className="text-small text-secondary">{categoryLabels[listing.category]}</p>
            <h1 className="text-h1">
              {listing.make} {listing.model} {listing.year}
            </h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-secondary">
              <span>
                {listing.district}, {listing.city.name}
              </span>
              <a href="#avis" className="hover:underline">
                <RatingBadge rating={listing.rating} />
              </a>
            </p>
          </div>
          <ul className="flex flex-wrap gap-2 text-small" aria-label="Caractéristiques">
            {specs.map((spec) => (
              <li key={spec} className="rounded-md border border-default bg-surface px-3 py-2">
                {spec}
              </li>
            ))}
          </ul>
          {listing.description && (
            <section className="flex flex-col gap-2">
              <h2 className="text-h3">Description</h2>
              <p className="text-body whitespace-pre-line text-secondary">{listing.description}</p>
            </section>
          )}
          <section className="flex flex-col gap-2">
            <h2 className="text-h3">Contrôlé par Dohoun</h2>
            <ul className="flex flex-col gap-1 text-small">
              <li>✓ {listing.publisher.badge}</li>
              <li>✓ Carte grise, assurance et visite technique vérifiées</li>
            </ul>
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-h3">Conditions</h2>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-small text-secondary">
              {conditions.map((condition) => (
                <li key={condition}>{condition}</li>
              ))}
            </ul>
          </section>
          <Suspense fallback={null}>
            <Unavailable id={listing.id} />
          </Suspense>
          <p className="rounded-lg border border-default bg-surface p-4 text-small">
            Proposé par{' '}
            <Link
              href={profileHref(listing.publisher)}
              className="font-semibold text-brand underline underline-offset-4"
            >
              {listing.publisher.displayName}
            </Link>{' '}
            · {listing.publisher.kind === 'AGENCY' ? 'Agence' : 'Particulier'} ·{' '}
            {listing.publisher.badge}
          </p>
          <section id="avis" className="flex scroll-mt-6 flex-col gap-3">
            <h2 className="text-h3">Avis des locataires</h2>
            <ReviewList
              source={{ kind: 'listing', id: listing.id }}
              emptyText="Pas encore d’avis sur ce véhicule : les locataires notent après chaque location."
            />
          </section>
        </div>
        <aside aria-label="Prix et réservation">
          <BookingBox listing={listing} dates={dates} withDriver={withDriver} problem={problem} />
        </aside>
      </div>
    </>
  );
}

export default function ListingPage({ params, searchParams }: PageProps<'/vehicules/[id]'>) {
  return (
    <Suspense
      fallback={<p className="min-h-svh text-body text-secondary">Chargement de l’annonce…</p>}
    >
      <Listing params={params} searchParams={searchParams} />
    </Suspense>
  );
}
