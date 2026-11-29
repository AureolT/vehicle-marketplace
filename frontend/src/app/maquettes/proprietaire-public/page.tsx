import type { Metadata } from 'next';
import { reviews, vehicles } from '../_components/data';
import { PublicFrame } from '../_components/frames';
import { Avatar, Badge, Rating, Stars } from '../_components/ui';
import { VehicleCard } from '../_components/vehicle-card';

export const metadata: Metadata = { title: 'Profil du propriétaire' };

export default function OwnerProfileMockup() {
  const own = vehicles.filter((vehicle) => vehicle.ownerKind === 'Particulier').slice(0, 2);
  return (
    <PublicFrame wide>
      <section className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <Avatar name="Koffi Adjovi" size="lg" />
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Koffi A.</h1>
          <p className="flex flex-wrap items-center gap-2 text-small text-secondary">
            <Badge tone="success">Identité vérifiée</Badge>
            <Badge tone="success">Téléphone vérifié</Badge>
            Membre depuis mars 2026 · Cotonou
          </p>
          <Rating value={4.8} count={23} />
        </div>
      </section>
      <dl className="grid grid-cols-3 gap-3 text-center">
        {[
          ['Locations', '31'],
          ['Taux d’acceptation', '94 %'],
          ['Délai de réponse', '~ 1 h'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-default bg-surface p-4">
            <dt className="text-caption text-secondary">{label}</dt>
            <dd className="text-h3">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Ses véhicules</h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {own.map((vehicle, index) => (
            <VehicleCard key={vehicle.id} vehicle={vehicle} index={index} />
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-h2">Avis des locataires</h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {reviews.map((review) => (
            <li
              key={review.author}
              className="flex flex-col gap-2 rounded-lg border border-default bg-surface p-4"
            >
              <Stars value={review.rating} label="Note" />
              <p className="text-small">{review.text}</p>
              <p className="text-caption text-secondary">
                {review.author} · {review.date}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </PublicFrame>
  );
}
