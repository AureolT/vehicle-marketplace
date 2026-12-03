'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import {
  type Booking,
  type CancellationPreview,
  cancelReasonLabels,
  formatDeadline,
  RENTER_CANCEL_REASONS,
} from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { formatFcfa } from '@/lib/vehicles';

type Reason = (typeof RENTER_CANCEL_REASONS)[number];

function Amounts({ booking, preview }: { booking: Booking; preview: CancellationPreview }) {
  if (!preview.paid) {
    return (
      <p className="text-body">
        Rien n’a encore été payé : l’annulation est gratuite et aucun montant ne sera prélevé.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p
        className={
          preview.late
            ? 'rounded-md bg-danger-subtle px-4 py-3 text-small text-danger'
            : 'rounded-md bg-success-subtle px-4 py-3 text-small text-success'
        }
      >
        {preview.late
          ? `Moins de 48 h avant le départ : la moitié du prix de la location est retenue. La caution vous est rendue.`
          : `Vous annulez plus de 48 h avant le départ : tout vous est rendu.`}
      </p>
      <dl className="flex flex-col gap-2 text-small">
        <div className="flex justify-between gap-4">
          <dt className="text-secondary">Prix de la location</dt>
          <dd>{formatFcfa(booking.price.totalAmount)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-secondary">Caution</dt>
          <dd>{formatFcfa(booking.price.depositAmount)}</dd>
        </div>
        {preview.retainedAmount > 0 && (
          <div className="flex justify-between gap-4 text-danger">
            <dt>Retenu (50 % du prix)</dt>
            <dd>− {formatFcfa(preview.retainedAmount)}</dd>
          </div>
        )}
        <div className="mt-1 flex justify-between gap-4 border-t border-default pt-3 text-body font-semibold">
          <dt>Vous récupérez</dt>
          <dd>{formatFcfa(preview.renterRefundAmount)}</dd>
        </div>
      </dl>
      <p className="text-small text-secondary">
        Remboursé sur le numéro Mobile Money qui a payé (après un paiement par carte, vous choisirez
        le réseau de votre numéro vérifié). Vous serez prévenu dès le remboursement.
      </p>
    </div>
  );
}

export function CancelBooking() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [preview, setPreview] = useState<CancellationPreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [reason, setReason] = useState<Reason | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([
      call(api.GET('/api/v1/bookings/mine/{id}', { params: { path: { id } } })),
      call(api.GET('/api/v1/bookings/mine/{id}/cancellation', { params: { path: { id } } })),
    ]).then(([loaded, previewed]) => {
      if (loaded.ok && previewed.ok) {
        setBooking(loaded.data);
        setPreview(previewed.data);
      } else setFailed(true);
    });
  }, [id]);

  if (failed) {
    return (
      <FormAlert>
        Réservation introuvable. <Link href="/compte/reservations">Mes réservations</Link>
      </FormAlert>
    );
  }
  if (!booking || !preview) return <p className="text-body text-secondary">Chargement…</p>;

  const withdrawing = booking.status === 'PENDING';
  const backHref = `/compte/reservations/${booking.id}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/bookings/mine/{id}/cancel', {
        params: { path: { id } },
        body: reason ? { reason } : {},
      }),
    );
    if (result.ok) {
      toast(withdrawing ? 'Demande retirée.' : 'Réservation annulée.');
      router.push(backHref);
      return;
    }
    setBusy(false);
    const message = (result.error as { message?: string } | undefined)?.message;
    setError(message ?? 'Connexion impossible. Vérifiez votre réseau et réessayez.');
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={backHref}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Retour à la réservation
        </Link>
        <h1 className="text-h1">{withdrawing ? 'Retirer ma demande' : 'Annuler la réservation'}</h1>
        <p className="text-small text-secondary">
          {booking.vehicle.make} {booking.vehicle.model} · du {dayLabel(booking.startsOn)} au{' '}
          {dayLabel(booking.endsOn)}
        </p>
      </div>

      {!preview.cancellable ? (
        <FormAlert>{preview.problem}</FormAlert>
      ) : (
        <>
          <Card
            title="Politique d’annulation"
            description={`Annulation gratuite jusqu’au ${formatDeadline(preview.freeUntil)}.`}
          >
            <Amounts booking={booking} preview={preview} />
          </Card>

          <SelectField
            label="Pourquoi annulez-vous ? (facultatif)"
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value as Reason | '')}
            options={[
              { value: '', label: 'Choisir une raison' },
              ...RENTER_CANCEL_REASONS.map((value) => ({
                value,
                label: cancelReasonLabels[value],
              })),
            ]}
          />

          {error && <FormAlert>{error}</FormAlert>}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href={backHref} className={buttonClasses({ variant: 'secondary' })}>
              Garder ma réservation
            </Link>
            <Button type="submit" disabled={busy}>
              {busy ? 'Annulation…' : withdrawing ? 'Retirer ma demande' : 'Confirmer l’annulation'}
            </Button>
          </div>
          <p className="text-small text-secondary">
            {booking.publisher.displayName} est prévenu immédiatement et les dates sont libérées.
            L’annulation est définitive.
          </p>
        </>
      )}
    </form>
  );
}
