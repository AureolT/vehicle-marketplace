import { notFound } from 'next/navigation';
import { ListingCard } from '@/components/listings/listing-card';
import { serverApi } from '@/lib/api/server';
import type { components } from '@/lib/api/schema';
import { ReviewList } from './review-list';
import { RatingBadge } from './stars';

export type PublicProfile = components['schemas']['PublicProfile'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const monthFormat = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });

export async function loadProfile(kind: 'owner' | 'agency', id: string) {
  if (!UUID.test(id)) return null;
  const path = { id };
  const { data } = await (
    kind === 'owner'
      ? serverApi.GET('/api/v1/profiles/owners/{id}', { params: { path } })
      : serverApi.GET('/api/v1/profiles/agencies/{id}', { params: { path } })
  ).catch(() => ({ data: undefined }));
  return data ?? null;
}

// Profil public d'un loueur (CU-AVI-02) : jamais de nom complet, téléphone, e-mail ni plaque.
export async function PublicProfileView({ kind, id }: { kind: 'owner' | 'agency'; id: string }) {
  const profile = await loadProfile(kind, id);
  if (!profile) notFound();
  const initial = profile.displayName.charAt(0).toUpperCase();
  const stats = [
    ['Locations terminées', String(profile.completedRentals)],
    ['Avis', String(profile.rating.count)],
    ['Annonces en ligne', String(profile.listings.length)],
  ];
  return (
    <>
      <section className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <span
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-h2 text-brand"
        >
          {initial}
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">{profile.displayName}</h1>
          <p className="flex flex-wrap items-center gap-2 text-small text-secondary">
            {profile.badges.map((badge) => (
              <span
                key={badge}
                className="rounded-sm bg-success-subtle px-2 py-0.5 text-caption font-medium text-success"
              >
                {badge}
              </span>
            ))}
            <span>
              {profile.kind === 'AGENCY' ? 'Agence' : 'Particulier'} · Sur Dohoun depuis{' '}
              {monthFormat.format(new Date(profile.memberSince))}
              {profile.city ? ` · ${profile.city}` : ''}
            </span>
          </p>
          <RatingBadge rating={profile.rating} />
        </div>
      </section>
      <dl className="grid grid-cols-3 gap-3 text-center">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-default bg-surface p-4">
            <dt className="text-caption text-secondary">{label}</dt>
            <dd className="text-h3">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Ses véhicules</h2>
        {profile.listings.length === 0 ? (
          <p className="text-small text-secondary">Aucune annonce en ligne pour le moment.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {profile.listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Avis des locataires</h2>
        <ReviewList source={{ kind, id }} emptyText="Pas encore d’avis." />
      </section>
    </>
  );
}
