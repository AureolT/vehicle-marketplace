'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookingStatusBadge } from '@/components/bookings/booking-ui';
import { Button, buttonClasses } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import { type Booking, timeLeft } from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { formatFcfa } from '@/lib/vehicles';

function NextStep({ booking }: { booking: Booking }) {
  if (booking.status === 'PENDING') {
    const left = timeLeft(booking.respondBy);
    return <>{left ? `Réponse du propriétaire attendue ${left}` : 'Délai de réponse dépassé'}</>;
  }
  if (booking.status === 'ACCEPTED' && booking.payBy) {
    const left = timeLeft(booking.payBy);
    return <>{left ? `À payer ${left}` : 'Délai de paiement dépassé'}</>;
  }
  return null;
}

export function BookingsList() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/bookings/mine')).then((result) => {
      if (!result.ok) return setFailed(true);
      setBookings(result.data.data);
      setNextCursor(result.data.nextCursor);
    });
  }, []);

  async function loadMore(cursor: string) {
    const result = await call(api.GET('/api/v1/bookings/mine', { params: { query: { cursor } } }));
    if (!result.ok) return setFailed(true);
    setBookings((current) => [...(current ?? []), ...result.data.data]);
    setNextCursor(result.data.nextCursor);
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1">Mes réservations</h1>
      {failed && (
        <FormAlert>Impossible de charger vos réservations. Réessayez plus tard.</FormAlert>
      )}
      {!failed && !bookings && <p className="text-body text-secondary">Chargement…</p>}
      {bookings?.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-default bg-surface p-5">
          <p className="text-body">Vous n’avez encore aucune réservation.</p>
          <Link href="/" className={buttonClasses()}>
            Trouver un véhicule
          </Link>
        </div>
      )}
      {bookings && bookings.length > 0 && (
        <ul className="flex flex-col gap-3">
          {bookings.map((booking) => (
            <li key={booking.id}>
              <Link
                href={`/compte/reservations/${booking.id}`}
                className="flex gap-4 rounded-lg border border-default bg-surface p-4 hover:border-strong focus-visible:outline-2 focus-visible:outline-focus"
              >
                {booking.vehicle.coverPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element -- miniature mise en cache par l'API
                  <img
                    src={booking.vehicle.coverPhoto.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="h-16 w-24 shrink-0 rounded-md bg-subtle object-cover"
                  />
                ) : (
                  <span aria-hidden="true" className="h-16 w-24 shrink-0 rounded-md bg-subtle" />
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {booking.vehicle.make} {booking.vehicle.model}
                    </span>
                    <BookingStatusBadge status={booking.status} />
                  </span>
                  <span className="text-small text-secondary">
                    Du {dayLabel(booking.startsOn)} au {dayLabel(booking.endsOn)} ·{' '}
                    {booking.vehicle.city} · {formatFcfa(booking.price.totalAmount)}
                  </span>
                  <span className="text-small text-secondary">
                    <NextStep booking={booking} />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {nextCursor && (
        <Button
          variant="secondary"
          disabled={loadingMore}
          onClick={async () => {
            setLoadingMore(true);
            await loadMore(nextCursor);
            setLoadingMore(false);
          }}
        >
          {loadingMore ? 'Chargement…' : 'Voir plus'}
        </Button>
      )}
    </div>
  );
}
