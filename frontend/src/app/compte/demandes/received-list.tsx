'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { BookingStatusBadge } from '@/components/bookings/booking-ui';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { api, call } from '@/lib/api/client';
import {
  type BookingStatus,
  type ReceivedBookingSummary,
  receivedStatusLabels,
  timeLeft,
} from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';
import { formatFcfa } from '@/lib/vehicles';

// Filtres gardés dans l'adresse : le retour depuis une demande retrouve le même onglet.
const FILTERS: { key: string; label: string; status?: BookingStatus; empty: string }[] = [
  {
    key: 'a-traiter',
    label: 'À traiter',
    status: 'PENDING',
    empty: 'Aucune demande à traiter pour le moment.',
  },
  {
    key: 'paiement',
    label: 'Paiement attendu',
    status: 'ACCEPTED',
    empty: 'Aucune réservation en attente de paiement.',
  },
  { key: 'payees', label: 'Payées', status: 'CONFIRMED', empty: 'Aucune réservation payée.' },
  { key: 'toutes', label: 'Toutes', empty: 'Vous n’avez encore reçu aucune demande.' },
];

function filterHref(filter: string, agencyId: string) {
  const query = new URLSearchParams();
  if (filter !== 'a-traiter') query.set('statut', filter);
  if (agencyId) query.set('agence', agencyId);
  return `/compte/demandes${query.size > 0 ? `?${query.toString()}` : ''}`;
}

function NextStep({ booking }: { booking: ReceivedBookingSummary }) {
  if (booking.status === 'PENDING') {
    const left = timeLeft(booking.respondBy);
    return <>{left ? `Répondre ${left}` : 'Délai de réponse dépassé'}</>;
  }
  if (booking.status === 'ACCEPTED' && booking.payBy) {
    const left = timeLeft(booking.payBy);
    return <>{left ? `Paiement du locataire attendu ${left}` : 'Délai de paiement dépassé'}</>;
  }
  if (booking.withDriver && booking.agency && booking.status === 'CONFIRMED') {
    return (
      <>
        {booking.driver
          ? `Chauffeur : ${booking.driver.firstName} ${booking.driver.lastName}`
          : 'Chauffeur à affecter'}
      </>
    );
  }
  return null;
}

export function ReceivedList() {
  const params = useSearchParams();
  const router = useRouter();
  const { agencies } = useCurrentUser();
  const managed = agencies.filter((agency) => agency.myRoles.some((role) => role !== 'DRIVER'));
  const filter = FILTERS.find(({ key }) => key === params.get('statut')) ?? FILTERS[0]!;
  const agencyId = managed.some(({ id }) => id === params.get('agence'))
    ? (params.get('agence') ?? '')
    : '';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Demandes reçues</h1>
        <p className="text-body text-secondary">
          Répondez sous 24 h : au-delà, la demande expire et le locataire cherche ailleurs.
        </p>
      </div>

      {managed.length > 0 && (
        <SelectField
          label="Véhicules"
          value={agencyId}
          onChange={(event) => {
            router.replace(filterHref(filter.key, event.target.value));
          }}
          options={[
            { value: '', label: 'Tous mes véhicules' },
            ...managed.map(({ id, name }) => ({ value: id, label: `Agence ${name}` })),
          ]}
          className="sm:max-w-xs"
        />
      )}

      <nav aria-label="Filtrer les demandes" className="-mx-1 flex gap-2 overflow-x-auto px-1">
        {FILTERS.map(({ key, label }) => (
          <Link
            key={key}
            href={filterHref(key, agencyId)}
            aria-current={key === filter.key ? 'page' : undefined}
            className={cx(
              'shrink-0 rounded-full px-3 py-1.5 text-small font-medium focus-visible:outline-2 focus-visible:outline-focus',
              key === filter.key
                ? 'bg-brand text-on-brand'
                : 'border border-default bg-surface text-secondary hover:bg-subtle',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      <ReceivedResults
        key={`${filter.key}:${agencyId}`}
        status={filter.status}
        agencyId={agencyId}
        empty={filter.empty}
      />
    </div>
  );
}

// Monté de nouveau à chaque changement de filtre (clé) : la liste repart de zéro.
function ReceivedResults({
  status,
  agencyId,
  empty,
}: {
  status?: BookingStatus;
  agencyId: string;
  empty: string;
}) {
  const [bookings, setBookings] = useState<ReceivedBookingSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(
    (pageToLoad: number) =>
      call(
        api.GET('/api/v1/bookings/received', {
          params: {
            query: {
              page: pageToLoad,
              ...(status ? { status } : {}),
              ...(agencyId ? { agencyId } : {}),
            },
          },
        }),
      ),
    [status, agencyId],
  );

  function show(result: Awaited<ReturnType<typeof fetchPage>>, pageToLoad: number) {
    if (!result.ok) return setFailed(true);
    setBookings((current) =>
      pageToLoad === 1 ? result.data.data : [...(current ?? []), ...result.data.data],
    );
    setTotal(result.data.total);
    setPage(pageToLoad);
  }

  async function load(pageToLoad: number) {
    show(await fetchPage(pageToLoad), pageToLoad);
  }

  useEffect(() => {
    void fetchPage(1).then((result) => show(result, 1));
    // show ne fait que ranger le résultat ; le composant est remonté à chaque filtre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPage]);

  return (
    <>
      {failed && <FormAlert>Impossible de charger les demandes. Réessayez plus tard.</FormAlert>}
      {!failed && !bookings && <p className="text-body text-secondary">Chargement…</p>}
      {bookings?.length === 0 && (
        <p className="rounded-lg border border-default bg-surface p-5 text-body">{empty}</p>
      )}
      {bookings && bookings.length > 0 && (
        <ul className="flex flex-col gap-3">
          {bookings.map((booking) => (
            <li key={booking.id}>
              <Link
                href={`/compte/demandes/${booking.id}`}
                className="flex flex-col gap-1 rounded-lg border border-default bg-surface p-4 hover:border-strong focus-visible:outline-2 focus-visible:outline-focus"
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {booking.renter.firstName} {booking.renter.lastName}
                  </span>
                  <span className="text-small font-medium">{formatFcfa(booking.totalAmount)}</span>
                </span>
                <span className="text-small text-secondary">
                  {booking.vehicle.make} {booking.vehicle.model} · du {dayLabel(booking.startsOn)}{' '}
                  au {dayLabel(booking.endsOn)} · {booking.days} jour{booking.days > 1 ? 's' : ''}
                  {booking.withDriver ? ' · avec chauffeur' : ''}
                  {booking.agency && !agencyId ? ` · ${booking.agency.name}` : ''}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <BookingStatusBadge status={booking.status} labels={receivedStatusLabels} />
                  <span className="text-caption text-secondary">
                    <NextStep booking={booking} />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {bookings && bookings.length < total && (
        <Button
          variant="secondary"
          disabled={loadingMore}
          onClick={async () => {
            setLoadingMore(true);
            await load(page + 1);
            setLoadingMore(false);
          }}
        >
          {loadingMore ? 'Chargement…' : 'Voir plus'}
        </Button>
      )}
    </>
  );
}
