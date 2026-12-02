import { parsePhoneNumberFromString } from 'libphonenumber-js';
import Link from 'next/link';
import { BookingStatusBadge } from '@/components/bookings/booking-ui';
import { buttonClasses } from '@/components/ui/button';
import { type BookingStatus, bookingStatusLabels, type Mission } from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';

// Le chauffeur ne parle pas d'argent : « Confirmée » plutôt que « Payée », jamais de montant.
export const missionStatusLabels: Record<BookingStatus, string> = {
  ...bookingStatusLabels,
  ACCEPTED: 'En attente du paiement',
  CONFIRMED: 'Confirmée',
};

const displayPhone = (phone: string) =>
  parsePhoneNumberFromString(phone)?.formatInternational() ?? phone;

export function MissionCard({ mission, linked = false }: { mission: Mission; linked?: boolean }) {
  const title = `Du ${dayLabel(mission.startsOn)} au ${dayLabel(mission.endsOn)}`;
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-4 rounded-lg border border-default bg-surface p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3">
          {linked ? (
            <Link href={`/compte/missions/${mission.id}`} className="hover:underline">
              {title}
            </Link>
          ) : (
            title
          )}
        </h2>
        <BookingStatusBadge status={mission.status} labels={missionStatusLabels} />
      </div>
      <dl className="grid gap-3 text-small sm:grid-cols-2">
        <div>
          <dt className="text-secondary">Véhicule</dt>
          <dd>
            {mission.vehicle.make} {mission.vehicle.model} {mission.vehicle.year} ·{' '}
            {mission.vehicle.color} · {mission.vehicle.registrationNumber}
          </dd>
        </div>
        <div>
          <dt className="text-secondary">Client</dt>
          <dd>
            {mission.renter.firstName} {mission.renter.lastName}
            {mission.renter.phone ? ` · ${displayPhone(mission.renter.phone)}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-secondary">Prise en charge</dt>
          <dd>
            {mission.pickup.district}, {mission.pickup.city}
          </dd>
        </div>
        <div>
          <dt className="text-secondary">Agence</dt>
          <dd>
            {mission.agency.name} · {mission.days} jour{mission.days > 1 ? 's' : ''} · réf.{' '}
            {mission.reference}
          </dd>
        </div>
      </dl>
      {mission.renter.phone ? (
        <a
          href={`tel:${mission.renter.phone}`}
          className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'w-fit' })}
        >
          Appeler le client
        </a>
      ) : (
        mission.status === 'ACCEPTED' && (
          <p className="text-small text-secondary">
            Le nom complet et le numéro du client s’afficheront une fois la réservation payée.
          </p>
        )
      )}
    </section>
  );
}
