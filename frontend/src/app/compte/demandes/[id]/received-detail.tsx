'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useId, useState } from 'react';
import { BookingStatusBadge } from '@/components/bookings/booking-ui';
import { Button, buttonClasses } from '@/components/ui/button';
import { ContractCard, ContractNotice } from '@/components/bookings/contract';
import { DisputesCard } from '@/components/disputes/disputes-card';
import { InspectionsCard } from '@/components/inspections/inspections-card';
import { BookingReviewsCard } from '@/components/reviews/booking-reviews-card';
import { ReviewList } from '@/components/reviews/review-list';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import {
  cancelReasonLabels,
  DECLINE_REASONS,
  type DeclineReason,
  declineReasonLabels,
  formatDeadline,
  type ReceivedBooking,
  receivedStatusLabels,
  timeLeft,
} from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { cx } from '@/lib/cx';
import { formatDate } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { formatFcfa } from '@/lib/vehicles';
import { DriverCard } from './driver-card';

const COMMENT_MAX = 300;
const CANCELLABLE: ReceivedBooking['status'][] = ['ACCEPTED', 'CONFIRMED'];

// « Identité vérifiée », « Permis non vérifié » : l'accord suit le nom.
function Check({
  ok,
  label,
  feminine = false,
}: {
  ok: boolean;
  label: string;
  feminine?: boolean;
}) {
  return (
    <li
      className={cx(
        'rounded-sm px-2 py-0.5 text-caption font-medium',
        ok ? 'bg-success-subtle text-success' : 'bg-subtle text-secondary',
      )}
    >
      {label} {ok ? '' : 'non '}vérifié{feminine ? 'e' : ''}
    </li>
  );
}

function RenterCard({ booking }: { booking: ReceivedBooking }) {
  const { renter } = booking;
  return (
    <Card title="Locataire">
      <div className="flex flex-col gap-2">
        <span className="text-body font-semibold">
          {renter.firstName} {renter.lastName}
        </span>
        <ul className="flex flex-wrap gap-1.5" aria-label="Vérifications du locataire">
          <Check ok={renter.identityVerified} label="Identité" feminine />
          <Check ok={renter.phoneVerified} label="Téléphone" />
          <Check ok={renter.driverLicenseVerified} label="Permis" />
        </ul>
        <span className="text-small text-secondary">
          Membre depuis le {formatDate(renter.memberSince)} ·{' '}
          {renter.completedRentals === 0
            ? 'aucune location terminée'
            : `${renter.completedRentals} location${renter.completedRentals > 1 ? 's' : ''} terminée${renter.completedRentals > 1 ? 's' : ''}`}
        </span>
        {renter.phone ? (
          <a
            href={`tel:${renter.phone}`}
            className="w-fit text-small font-medium text-brand underline underline-offset-4"
          >
            {formatPhone(renter.phone)}
          </a>
        ) : (
          <span className="text-caption text-secondary">
            Son numéro vous est donné une fois la réservation payée.
          </span>
        )}
      </div>
      {booking.message && (
        <blockquote className="rounded-md bg-subtle px-4 py-3 text-small">
          « {booking.message} »
        </blockquote>
      )}
      <div className="flex flex-col gap-2 border-t border-default pt-4">
        <h3 className="text-small font-semibold">Avis des loueurs sur {renter.firstName}</h3>
        <ReviewList
          source={{ kind: 'renter', id: booking.id }}
          emptyText="Aucun avis pour le moment : les loueurs notent leurs locataires après chaque location."
        />
      </div>
    </Card>
  );
}

function PayoutCard({ booking }: { booking: ReceivedBooking }) {
  const { price } = booking;
  const line = (label: string, amount: string, className?: string) => (
    <div className={cx('flex justify-between gap-4', className)}>
      <dt className={className ? undefined : 'text-secondary'}>{label}</dt>
      <dd className="whitespace-nowrap">{amount}</dd>
    </div>
  );
  return (
    <Card title="Ce que vous recevrez">
      <dl className="flex flex-col gap-2 text-small">
        {line(
          `${formatFcfa(price.dailyPrice)} × ${booking.days} jour${booking.days > 1 ? 's' : ''}`,
          formatFcfa(price.baseAmount),
        )}
        {price.discountAmount > 0 &&
          line(
            `Réduction (${price.discountPercent} %)`,
            `− ${formatFcfa(price.discountAmount)}`,
            'text-success',
          )}
        {price.driverAmount > 0 && line('Chauffeur', formatFcfa(price.driverAmount))}
        {line('Prix payé par le locataire', formatFcfa(price.totalAmount))}
        {line(
          `Commission Dohoun (${price.commissionRateBps / 100} %)`,
          `− ${formatFcfa(price.commissionAmount)}`,
        )}
        <div className="mt-1 flex justify-between gap-4 border-t border-default pt-3 text-body font-semibold">
          <dt>Versement au départ</dt>
          <dd className="whitespace-nowrap">{formatFcfa(price.payoutAmount)}</dd>
        </div>
      </dl>
      <p className="text-small text-secondary">
        Versé automatiquement dès que l’état des lieux de départ est signé par vous et par le
        locataire. La caution ({formatFcfa(price.depositAmount)}) est conservée par Dohoun et
        n’entre pas dans le versement.
      </p>
    </Card>
  );
}

function Outcome({ booking }: { booking: ReceivedBooking }) {
  if (booking.status === 'PENDING') {
    const left = timeLeft(booking.respondBy);
    return left ? (
      <FormAlert tone="info">
        Répondez avant le {formatDeadline(booking.respondBy)} ({left}) : sans réponse, la demande
        expire.
      </FormAlert>
    ) : (
      <FormAlert>Le délai de réponse est dépassé : la demande va expirer.</FormAlert>
    );
  }
  if (booking.status === 'ACCEPTED') {
    return (
      <FormAlert tone="success">
        Demande acceptée : les dates sont bloquées dans votre calendrier.
        {booking.payBy
          ? ` Le locataire doit payer avant le ${formatDeadline(booking.payBy)}, sinon la réservation expire et les dates sont libérées.`
          : ''}
      </FormAlert>
    );
  }
  if (booking.status === 'CONFIRMED') {
    return (
      <FormAlert tone="success">
        Réservation payée. Rendez-vous le {dayLabel(booking.startsOn)} pour l’état des lieux de
        départ.
      </FormAlert>
    );
  }
  if (booking.status === 'DECLINED') {
    return (
      <FormAlert tone="info">
        {booking.respondedAt ? 'Demande refusée' : 'Demande refusée automatiquement'}
        {booking.declineReason
          ? ` (motif : ${declineReasonLabels[booking.declineReason].toLowerCase()})`
          : ''}
        .{booking.declineComment ? ` « ${booking.declineComment} »` : ''}
      </FormAlert>
    );
  }
  if (booking.status === 'EXPIRED') {
    return (
      <FormAlert tone="info">
        {booking.payBy
          ? 'Le locataire n’a pas payé à temps : la réservation a expiré et les dates sont libérées.'
          : 'La demande a expiré faute de réponse dans les 24 h.'}
      </FormAlert>
    );
  }
  if (booking.status === 'CANCELLED' && booking.cancellation) {
    const { cancellation } = booking;
    return (
      <FormAlert tone="info">
        {cancellation.cancelledBy === 'RENTER'
          ? 'Le locataire a annulé'
          : 'Vous avez annulé cette réservation'}
        {cancellation.reason ? ` (${cancelReasonLabels[cancellation.reason].toLowerCase()})` : ''}.
        {cancellation.renterRefundAmount > 0
          ? ` ${formatFcfa(cancellation.renterRefundAmount)} remboursés au locataire.`
          : ''}
        {cancellation.payoutAmount > 0
          ? ` ${formatFcfa(cancellation.payoutAmount)} vous seront versés (part retenue, commission déduite).`
          : ''}
      </FormAlert>
    );
  }
  return null;
}

function ResponseCard({
  booking,
  onAnswered,
}: {
  booking: ReceivedBooking;
  onAnswered: (booking: ReceivedBooking) => void;
}) {
  const toast = useToast();
  const commentId = useId();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState<DeclineReason | ''>(
    booking.available === false ? 'VEHICLE_UNAVAILABLE' : '',
  );
  const [comment, setComment] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const path = { params: { path: { id: booking.id } } };

  async function accept() {
    setBusy('accept');
    setError(null);
    const result = await call(api.POST('/api/v1/bookings/received/{id}/accept', path));
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    toast('Demande acceptée : le locataire a 12 h pour payer.');
    onAnswered(result.data);
  }

  async function decline(event: FormEvent) {
    event.preventDefault();
    if (!reason) return setReasonError('Choisissez un motif.');
    setBusy('decline');
    setError(null);
    const result = await call(
      api.POST('/api/v1/bookings/received/{id}/decline', {
        ...path,
        body: { reason, ...(comment.trim() ? { comment: comment.trim() } : {}) },
      }),
    );
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    toast('Demande refusée. Le locataire est prévenu.', 'info');
    onAnswered(result.data);
  }

  return (
    <Card title="Votre réponse">
      {booking.available === false ? (
        <FormAlert>
          Ces dates ne sont plus libres (autre réservation ou dates bloquées) : vous ne pouvez que
          refuser cette demande.
        </FormAlert>
      ) : (
        <p className="text-small text-secondary">
          En acceptant, les dates sont bloquées dans votre calendrier et les autres demandes sur ces
          jours sont refusées automatiquement. Le locataire a ensuite 12 h pour payer.
        </p>
      )}
      {booking.available !== false && (
        <ContractNotice bookingId={booking.id} audience="manager">
          En acceptant, vous acceptez le contrat de location
          {booking.agency ? ' au nom de l’agence' : ''}.
        </ContractNotice>
      )}
      {error && <FormAlert>{error}</FormAlert>}
      {!declining ? (
        <div className="flex flex-col gap-3 sm:flex-row">
          {booking.available !== false && (
            <Button onClick={() => void accept()} loading={busy === 'accept'} disabled={!!busy}>
              Accepter la demande
            </Button>
          )}
          <Button variant="secondary" onClick={() => setDeclining(true)} disabled={!!busy}>
            Refuser
          </Button>
        </div>
      ) : (
        <form onSubmit={decline} noValidate className="flex flex-col gap-4">
          <SelectField
            label="Motif du refus"
            value={reason}
            error={reasonError}
            onChange={(event) => {
              setReason(event.target.value as DeclineReason | '');
              setReasonError(undefined);
            }}
            options={[
              { value: '', label: 'Choisir un motif' },
              ...DECLINE_REASONS.map((value) => ({ value, label: declineReasonLabels[value] })),
            ]}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={commentId} className="text-small font-medium">
              Commentaire (facultatif)
            </label>
            <textarea
              id={commentId}
              rows={3}
              maxLength={COMMENT_MAX}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            />
            <p className="text-caption text-secondary">
              {reason === 'RENTER_PROFILE'
                ? 'Pour ce motif, le commentaire reste interne : le locataire ne le voit pas.'
                : 'Montré au locataire avec le motif.'}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" loading={busy === 'decline'} disabled={!!busy}>
              Confirmer le refus
            </Button>
            <Button variant="secondary" onClick={() => setDeclining(false)} disabled={!!busy}>
              Retour
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

export function ReceivedDetail() {
  const { id } = useParams<{ id: string }>();
  const [booking, setBooking] = useState<ReceivedBooking | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloads, setReloads] = useState(0);
  const reload = useCallback(() => setReloads((count) => count + 1), []);

  useEffect(() => {
    void call(api.GET('/api/v1/bookings/received/{id}', { params: { path: { id } } })).then(
      (result) => {
        if (result.ok) setBooking(result.data);
        else setFailed(true);
      },
    );
  }, [id, reloads]);

  if (failed) {
    return (
      <FormAlert>
        Demande introuvable. <Link href="/compte/demandes">Demandes reçues</Link>
      </FormAlert>
    );
  }
  if (!booking) return <p className="text-body text-secondary">Chargement…</p>;

  const needsDriver =
    booking.withDriver && booking.agency !== null && CANCELLABLE.includes(booking.status);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/compte/demandes"
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Demandes reçues
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-h1">
            Demande de {booking.renter.firstName} {booking.renter.lastName}
          </h1>
          <BookingStatusBadge status={booking.status} labels={receivedStatusLabels} />
        </div>
        <p className="text-small text-secondary">
          Référence {booking.reference}
          {booking.agency ? ` · ${booking.agency.name}` : ''}
        </p>
      </div>

      <Outcome booking={booking} />

      <BookingReviewsCard
        bookingId={booking.id}
        audience="manager"
        bookingStatus={booking.status}
      />

      <InspectionsCard bookingId={booking.id} audience="manager" bookingStatus={booking.status} />

      <DisputesCard bookingId={booking.id} audience="manager" bookingStatus={booking.status} />

      <RenterCard booking={booking} />

      <Card title="Réservation">
        <dl className="grid gap-3 text-small sm:grid-cols-2">
          <div>
            <dt className="text-secondary">Véhicule</dt>
            <dd>
              <Link
                href={`/compte/vehicules/${booking.vehicle.id}#calendrier`}
                className="text-brand underline underline-offset-4"
              >
                {booking.vehicle.make} {booking.vehicle.model} {booking.vehicle.year}
              </Link>
            </dd>
          </div>
          <div>
            <dt className="text-secondary">Conduite</dt>
            <dd>{booking.withDriver ? 'Avec chauffeur' : 'Le locataire conduit'}</dd>
          </div>
          <div>
            <dt className="text-secondary">Dates</dt>
            <dd>
              Du {dayLabel(booking.startsOn)} au {dayLabel(booking.endsOn)} ({booking.days} jour
              {booking.days > 1 ? 's' : ''})
            </dd>
          </div>
          <div>
            <dt className="text-secondary">Reçue le</dt>
            <dd>{formatDate(booking.createdAt)}</dd>
          </div>
        </dl>
        {booking.available === true && (
          <p className="text-small text-success">Le véhicule est libre sur toute la période.</p>
        )}
      </Card>

      {booking.status === 'PENDING' && <ResponseCard booking={booking} onAnswered={setBooking} />}

      {needsDriver && <DriverCard booking={booking} onChanged={setBooking} onStale={reload} />}

      {['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(booking.status) && (
        <ContractCard bookingId={booking.id} audience="manager" />
      )}

      <PayoutCard booking={booking} />

      {CANCELLABLE.includes(booking.status) && (
        <Link
          href={`/compte/demandes/${booking.id}/annuler`}
          className={buttonClasses({ variant: 'secondary', className: 'w-fit' })}
        >
          Annuler la réservation
        </Link>
      )}
    </div>
  );
}
