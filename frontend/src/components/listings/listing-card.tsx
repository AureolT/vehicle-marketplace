import Link from 'next/link';
import { RatingBadge } from '@/components/reviews/stars';
import type { ListingSummary } from '@/lib/api/server';
import { categoryLabels, formatFcfa, transmissionLabels } from '@/lib/vehicles';

export function listingHref(id: string, dates?: { startsOn?: string; endsOn?: string }) {
  return dates?.startsOn && dates.endsOn
    ? `/vehicules/${id}?debut=${dates.startsOn}&fin=${dates.endsOn}`
    : `/vehicules/${id}`;
}

export function ListingCard({
  listing,
  dates,
}: {
  listing: ListingSummary;
  dates?: { startsOn?: string; endsOn?: string };
}) {
  const title = `${listing.make} ${listing.model}`;
  return (
    <li>
      <Link
        href={listingHref(listing.id, dates)}
        className="group flex h-full flex-col overflow-hidden rounded-lg border border-default bg-surface focus-visible:outline-2 focus-visible:outline-focus"
      >
        {listing.coverPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element -- miniature déjà réduite et mise en cache par l'API
          <img
            src={listing.coverPhoto.thumbnailUrl}
            alt={title}
            loading="lazy"
            className="aspect-[4/3] w-full bg-subtle object-cover"
          />
        ) : (
          <div aria-hidden="true" className="aspect-[4/3] w-full bg-subtle" />
        )}
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="text-body font-semibold group-hover:text-brand">
            {title} <span className="font-normal">({listing.year})</span>
          </h3>
          <p className="text-small text-secondary">
            {listing.district}, {listing.city.name}
          </p>
          <RatingBadge rating={listing.rating} />
          <ul className="flex flex-wrap gap-1.5 text-caption">
            <li className="rounded-sm bg-subtle px-2 py-0.5">{categoryLabels[listing.category]}</li>
            <li className="rounded-sm bg-subtle px-2 py-0.5">
              {transmissionLabels[listing.transmission]}
            </li>
            <li className="rounded-sm bg-subtle px-2 py-0.5">{listing.seats} places</li>
            {listing.driverOption !== 'WITHOUT_DRIVER' && (
              <li className="rounded-sm bg-accent-subtle px-2 py-0.5">
                {listing.driverOption === 'WITH_DRIVER' ? 'Avec chauffeur' : 'Chauffeur possible'}
              </li>
            )}
          </ul>
          <div className="mt-auto flex flex-col gap-1 border-t border-default pt-3">
            <span className="text-small">
              <span className="text-body font-semibold">{formatFcfa(listing.dailyPrice)}</span>
              <span className="text-secondary"> / jour</span>
            </span>
            {listing.quote && (
              <span className="text-small">
                {formatFcfa(listing.quote.totalAmount)}
                <span className="text-secondary">
                  {' '}
                  pour {listing.quote.days} jour{listing.quote.days > 1 ? 's' : ''}
                </span>
              </span>
            )}
            <span className="text-caption text-success">
              {listing.publisher.badge} · {listing.publisher.displayName}
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}
