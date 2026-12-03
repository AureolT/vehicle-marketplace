'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BookingStatusBadge, PriceBreakdown } from '@/components/bookings/booking-ui';
import { ContractCard, ContractNotice } from '@/components/bookings/contract';
import { DisputesCard } from '@/components/disputes/disputes-card';
import { InspectionsCard } from '@/components/inspections/inspections-card';
import { BookingReviewsCard } from '@/components/reviews/booking-reviews-card';
import { RefundsCard } from '@/components/payments/refunds-card';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import {
  type Booking,
  cancelReasonLabels,
  declineReasonLabels,
  formatDeadline,
  timeLeft,
} from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { formatDateTime } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { formatFcfa } from '@/lib/vehicles';

const CANCELLABLE: Booking['status'][] = ['PENDING', 'ACCEPTED', 'CONFIRMED'];

type StepState = 'done' | 'current' | 'todo';

function Steps({ booking }: { booking: Booking }) {
  const answered = booking.status !== 'PENDING';
  const paid = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].includes(booking.status);
  const steps: { title: string; detail: string; state: StepState }[] = [
    { title: 'Demande envoyée', detail: formatDateTime(booking.createdAt), state: 'done' },
    {
      title: 'Réponse du propriétaire',
      detail: answered
        ? 'Demande acceptée'
        : `Avant ${formatDeadline(booking.respondBy)} (${timeLeft(booking.respondBy) ?? 'délai dépassé'})`,
      state: answered ? 'done' : 'current',
    },
    {
      title: 'Paiement',
      detail: paid
        ? booking.paidAt
          ? `Payé le ${formatDateTime(booking.paidAt)}`
          : 'Payé'
        : booking.payBy
          ? `Avant ${formatDeadline(booking.payBy)} (${timeLeft(booking.payBy) ?? 'délai dépassé'})`
          : 'Mobile Money ou carte, dans les 12 h suivant l’accord',
      state: paid ? 'done' : answered ? 'current' : 'todo',
    },
    {
      title: 'État des lieux de départ',
      detail: `Le ${dayLabel(booking.startsOn)}, à la remise du véhicule : la location démarre à votre signature`,
      state:
        booking.status === 'IN_PROGRESS' || booking.status === 'COMPLETED'
          ? 'done'
          : booking.status === 'CONFIRMED'
            ? 'current'
            : 'todo',
    },
    {
      title: 'Retour et caution',
      detail: `Le ${dayLabel(booking.endsOn)} : état des lieux de retour, puis caution rendue`,
      state:
        booking.status === 'COMPLETED'
          ? 'done'
          : booking.status === 'IN_PROGRESS'
            ? 'current'
            : 'todo',
    },
  ];
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((step) => (
        <li key={step.title} className="flex gap-3">
          <span
            aria-hidden="true"
            className={
              step.state === 'done'
                ? 'mt-1 size-3 shrink-0 rounded-full bg-brand'
                : step.state === 'current'
                  ? 'mt-1 size-3 shrink-0 rounded-full bg-accent'
                  : 'mt-1 size-3 shrink-0 rounded-full border border-strong'
            }
          />
          <span className="flex flex-col">
            <span className={step.state === 'todo' ? 'text-secondary' : 'font-medium'}>
              {step.title}
            </span>
            <span className="text-small text-secondary">{step.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Outcome({ booking }: { booking: Booking }) {
  if (booking.status === 'DECLINED') {
    return (
      <FormAlert>
        {booking.publisher.displayName} ne peut pas vous louer ce véhicule
        {booking.declineReason
          ? ` (motif : ${declineReasonLabels[booking.declineReason].toLowerCase()})`
          : ''}
        .{booking.declineComment ? ` « ${booking.declineComment} »` : ''} Aucun montant n’a été
        prélevé.
      </FormAlert>
    );
  }
  if (booking.status === 'EXPIRED') {
    return (
      <FormAlert tone="info">
        {booking.payBy
          ? 'Le paiement n’a pas été reçu à temps : la réservation a expiré et les dates sont libérées.'
          : `${booking.publisher.displayName} n’a pas répondu à temps. Aucun montant n’a été prélevé.`}
      </FormAlert>
    );
  }
  if (booking.status === 'CANCELLED' && booking.cancellation) {
    const { cancellation } = booking;
    return (
      <FormAlert tone="info">
        {cancellation.cancelledBy === 'RENTER'
          ? 'Vous avez annulé cette réservation'
          : `${booking.publisher.displayName} a annulé cette réservation`}
        {cancellation.reason ? ` (${cancelReasonLabels[cancellation.reason].toLowerCase()})` : ''}.{' '}
        {cancellation.renterRefundAmount > 0
          ? `${formatFcfa(cancellation.renterRefundAmount)} vous sont remboursés sur votre Mobile Money : suivez le remboursement ci-dessous.`
          : 'Aucun montant n’a été prélevé.'}
      </FormAlert>
    );
  }
  if (booking.status === 'ACCEPTED') {
    return (
      <div className="flex flex-col gap-3">
        <FormAlert tone="success">
          Demande acceptée ! Payez
          {booking.payBy ? ` avant le ${formatDeadline(booking.payBy)}` : ''} par Mobile Money ou
          carte pour confirmer la réservation.
        </FormAlert>
        <Link
          href={`/compte/reservations/${booking.id}/paiement`}
          className={buttonClasses({ fullWidth: true })}
        >
          Payer {formatFcfa(booking.price.totalAmount + booking.price.depositAmount)}
        </Link>
        <ContractNotice bookingId={booking.id} audience="renter">
          En payant, vous acceptez le contrat de location.
        </ContractNotice>
      </div>
    );
  }
  return null;
}

export function BookingDetail() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/bookings/mine/{id}', { params: { path: { id } } })).then(
      (result) => {
        if (result.ok) setBooking(result.data);
        else setFailed(true);
      },
    );
  }, [id]);

  if (failed) {
    return (
      <FormAlert>
        Réservation introuvable. <Link href="/compte/reservations">Mes réservations</Link>
      </FormAlert>
    );
  }
  if (!booking) return <p className="text-body text-secondary">Chargement…</p>;

  const justSent = params.get('envoyee') === '1' && booking.status === 'PENDING';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/compte/reservations"
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Mes réservations
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-h1">
            {booking.vehicle.make} {booking.vehicle.model}
          </h1>
          <BookingStatusBadge status={booking.status} />
        </div>
        <p className="text-small text-secondary">Référence {booking.reference}</p>
      </div>

      {justSent && (
        <FormAlert tone="success">
          Demande envoyée à {booking.publisher.displayName}. Réponse attendue avant le{' '}
          {formatDeadline(booking.respondBy)} : vous serez prévenu dans l’application et par e-mail.
        </FormAlert>
      )}
      <Outcome booking={booking} />

      <BookingReviewsCard bookingId={booking.id} audience="renter" bookingStatus={booking.status} />

      <InspectionsCard bookingId={booking.id} audience="renter" bookingStatus={booking.status} />

      <DisputesCard bookingId={booking.id} audience="renter" bookingStatus={booking.status} />

      {['CONFIRMED', 'CANCELLED', 'EXPIRED', 'IN_PROGRESS', 'COMPLETED'].includes(
        booking.status,
      ) && <RefundsCard bookingId={booking.id} />}

      {['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(booking.status) && (
        <ContractCard bookingId={booking.id} audience="renter" />
      )}

      <Card title="La suite">
        <Steps booking={booking} />
      </Card>

      <Card title="Votre réservation">
        <dl className="grid gap-3 text-small sm:grid-cols-2">
          <div>
            <dt className="text-secondary">Dates</dt>
            <dd>
              Du {dayLabel(booking.startsOn)} au {dayLabel(booking.endsOn)} ({booking.days} jour
              {booking.days > 1 ? 's' : ''})
            </dd>
          </div>
          <div>
            <dt className="text-secondary">Lieu de remise</dt>
            <dd>
              {booking.vehicle.district}, {booking.vehicle.city}
            </dd>
          </div>
          <div>
            <dt className="text-secondary">Proposé par</dt>
            <dd>
              {booking.publisher.displayName} · {booking.publisher.badge}
            </dd>
          </div>
          <div>
            <dt className="text-secondary">Conduite</dt>
            <dd>{booking.withDriver ? 'Avec chauffeur' : 'Vous conduisez vous-même'}</dd>
          </div>
          {booking.vehicle.registrationNumber && (
            <div>
              <dt className="text-secondary">Immatriculation</dt>
              <dd>{booking.vehicle.registrationNumber}</dd>
            </div>
          )}
          {booking.contactPhone && (
            <div>
              <dt className="text-secondary">Téléphone de {booking.publisher.displayName}</dt>
              <dd>
                <a
                  href={`tel:${booking.contactPhone}`}
                  className="font-medium text-brand underline underline-offset-4"
                >
                  {formatPhone(booking.contactPhone)}
                </a>
              </dd>
            </div>
          )}
        </dl>
        {!booking.contactPhone && ['PENDING', 'ACCEPTED'].includes(booking.status) && (
          <p className="text-caption text-secondary">
            L’immatriculation et le téléphone du loueur vous sont donnés une fois la réservation
            payée.
          </p>
        )}
        {booking.message && (
          <blockquote className="rounded-md bg-subtle px-4 py-3 text-small">
            « {booking.message} »
          </blockquote>
        )}
      </Card>

      <Card title="Prix">
        <PriceBreakdown price={{ ...booking.price, days: booking.days }} />
      </Card>

      <div className="flex flex-wrap gap-3">
        {CANCELLABLE.includes(booking.status) && (
          <Link
            href={`/compte/reservations/${booking.id}/annuler`}
            className={buttonClasses({ variant: 'secondary' })}
          >
            {booking.status === 'PENDING' ? 'Retirer ma demande' : 'Annuler la réservation'}
          </Link>
        )}
        {['DECLINED', 'EXPIRED', 'CANCELLED'].includes(booking.status) && (
          <Link href="/" className={buttonClasses()}>
            Chercher un autre véhicule
          </Link>
        )}
      </div>
    </div>
  );
}
