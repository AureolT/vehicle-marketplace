'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import { cancelReasonLabels, OWNER_CANCEL_REASONS, type ReceivedBooking } from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { formatFcfa } from '@/lib/vehicles';

type Reason = (typeof OWNER_CANCEL_REASONS)[number];

const COMMENT_MAX = 300;

// Annulation par le propriétaire ou l'agence : remboursement total du locataire, motif obligatoire,
// aucune pénalité mais l'annulation est tracée (suivi par l'administration).
export function OwnerCancel() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const commentId = useId();
  const [booking, setBooking] = useState<ReceivedBooking | null>(null);
  const [failed, setFailed] = useState(false);
  const [reason, setReason] = useState<Reason | ''>('');
  const [comment, setComment] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/bookings/received/{id}', { params: { path: { id } } })).then(
      (result) => {
        if (result.ok) setBooking(result.data);
        else setFailed(true);
      },
    );
  }, [id]);

  if (failed) {
    return (
      <FormAlert>
        Réservation introuvable. <Link href="/compte/demandes">Demandes reçues</Link>
      </FormAlert>
    );
  }
  if (!booking) return <p className="text-body text-secondary">Chargement…</p>;

  const backHref = `/compte/demandes/${booking.id}`;
  const cancellable = booking.status === 'ACCEPTED' || booking.status === 'CONFIRMED';
  const paid = booking.status === 'CONFIRMED';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) return setReasonError('Choisissez un motif.');
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/bookings/received/{id}/cancel', {
        params: { path: { id } },
        body: { reason, ...(comment.trim() ? { comment: comment.trim() } : {}) },
      }),
    );
    if (result.ok) {
      toast('Réservation annulée. Le locataire est prévenu et remboursé.');
      router.push(backHref);
      return;
    }
    setBusy(false);
    setError(apiMessage(result.error));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={backHref}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Retour à la réservation
        </Link>
        <h1 className="text-h1">Annuler la réservation</h1>
        <p className="text-small text-secondary">
          {booking.vehicle.make} {booking.vehicle.model} · {booking.renter.firstName}{' '}
          {booking.renter.lastName} · du {dayLabel(booking.startsOn)} au {dayLabel(booking.endsOn)}
        </p>
      </div>

      {!cancellable ? (
        <FormAlert>
          {booking.status === 'PENDING'
            ? 'Cette demande attend encore votre réponse : refusez-la plutôt.'
            : 'Cette réservation ne peut plus être annulée.'}
        </FormAlert>
      ) : (
        <>
          <Card title="Ce qui se passe">
            <ul className="flex list-disc flex-col gap-2 pl-5 text-small">
              <li>
                {paid
                  ? `Le locataire est remboursé en totalité : ${formatFcfa(booking.price.totalAmount + booking.price.depositAmount)}, caution comprise.`
                  : 'Le locataire n’a pas encore payé : rien ne lui sera prélevé.'}
              </li>
              <li>Les dates sont libérées dans votre calendrier.</li>
              <li>
                Aucune pénalité, mais l’annulation est enregistrée : des annulations répétées sont
                examinées par Dohoun.
              </li>
              <li>Possible jusqu’au départ seulement ({dayLabel(booking.startsOn)}, 0 h).</li>
            </ul>
          </Card>

          <SelectField
            label="Motif de l’annulation"
            name="reason"
            value={reason}
            error={reasonError}
            onChange={(event) => {
              setReason(event.target.value as Reason | '');
              setReasonError(undefined);
            }}
            options={[
              { value: '', label: 'Choisir un motif' },
              ...OWNER_CANCEL_REASONS.map((value) => ({
                value,
                label: cancelReasonLabels[value],
              })),
            ]}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={commentId} className="text-small font-medium">
              Précisions (facultatif)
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
              Interne à Dohoun : le locataire ne voit que le motif.
            </p>
          </div>

          {error && <FormAlert>{error}</FormAlert>}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href={backHref} className={buttonClasses({ variant: 'secondary' })}>
              Garder la réservation
            </Link>
            <Button type="submit" loading={busy} disabled={busy}>
              Confirmer l’annulation
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
