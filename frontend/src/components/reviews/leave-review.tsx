'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { formatDeadline } from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import {
  bookingPath,
  COMMENT_MAX,
  CRITERIA,
  criteriaLabels,
  type BookingReviews,
  type CriterionKey,
  type ReviewAudience,
} from '@/lib/reviews';
import { StarInput } from './stars';

type Ratings = Record<'rating' | CriterionKey, number>;

const EMPTY: Ratings = {
  rating: 0,
  vehicleRating: 0,
  punctualityRating: 0,
  communicationRating: 0,
};

interface Trip {
  vehicle: string;
  startsOn: string;
  endsOn: string;
}

function useTrip(audience: ReviewAudience, id: string) {
  const [trip, setTrip] = useState<Trip | null>(null);
  useEffect(() => {
    const request =
      audience === 'renter'
        ? call(api.GET('/api/v1/bookings/mine/{id}', { params: { path: { id } } }))
        : call(api.GET('/api/v1/bookings/received/{id}', { params: { path: { id } } }));
    void request.then((result) => {
      if (result.ok) {
        const { vehicle, startsOn, endsOn } = result.data;
        setTrip({ vehicle: `${vehicle.make} ${vehicle.model}`, startsOn, endsOn });
      }
    });
  }, [audience, id]);
  return trip;
}

// Laisser un avis (CU-AVI-01) : quatre notes et un commentaire facultatif, envoyés une fois.
export function LeaveReview({ audience }: { audience: ReviewAudience }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const commentId = useId();
  const trip = useTrip(audience, id);
  const [state, setState] = useState<BookingReviews | null>(null);
  const [failed, setFailed] = useState(false);
  const [ratings, setRatings] = useState<Ratings>(EMPTY);
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<{ form?: string; fields: Record<string, string> }>({
    fields: {},
  });
  const [busy, setBusy] = useState(false);
  const backHref = bookingPath(audience, id);

  useEffect(() => {
    void call(api.GET('/api/v1/bookings/{id}/reviews', { params: { path: { id } } })).then(
      (result) => (result.ok ? setState(result.data) : setFailed(true)),
    );
  }, [id]);

  if (failed) {
    return (
      <FormAlert>
        Réservation introuvable. <Link href={backHref}>Retour</Link>
      </FormAlert>
    );
  }
  if (!state) return <p className="text-body text-secondary">Chargement…</p>;

  const renterSide = state.side === 'RENTER';
  const labels = criteriaLabels[state.side];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing = Object.entries(ratings).filter(([, value]) => value === 0);
    if (missing.length > 0) {
      setErrors({
        fields: Object.fromEntries(missing.map(([key]) => [key, 'Choisissez une note.'])),
      });
      return;
    }
    setBusy(true);
    setErrors({ fields: {} });
    const result = await call(
      api.POST('/api/v1/bookings/{id}/reviews', {
        params: { path: { id } },
        body: { ...ratings, comment: comment.trim() || null },
      }),
    );
    if (result.ok) {
      toast('Avis envoyé.');
      router.push(backHref);
      return;
    }
    setBusy(false);
    setErrors(toFormErrors(result.error, ['comment']));
  }

  const heading = (
    <div className="flex flex-col gap-1">
      <Link
        href={backHref}
        className="w-fit text-small font-medium text-brand underline underline-offset-4"
      >
        Retour à la réservation
      </Link>
      <h1 className="text-h1">
        {renterSide
          ? 'Comment s’est passée votre location ?'
          : `Comment s’est passée la location avec ${state.subject} ?`}
      </h1>
      {trip && (
        <p className="text-small text-secondary">
          {trip.vehicle} · {renterSide ? `${state.subject} · ` : ''}du {dayLabel(trip.startsOn)} au{' '}
          {dayLabel(trip.endsOn)}
        </p>
      )}
    </div>
  );

  if (!state.writable) {
    return (
      <div className="flex flex-col gap-6">
        {heading}
        <FormAlert tone="info">
          {state.mine
            ? 'Votre avis est déjà envoyé : il ne peut plus être modifié.'
            : state.bookingStatus !== 'COMPLETED'
              ? 'Vous pourrez laisser un avis une fois la location terminée.'
              : 'Le délai pour écrire un avis est passé.'}
        </FormAlert>
        <Link
          href={backHref}
          className={buttonClasses({ variant: 'secondary', className: 'w-fit' })}
        >
          Retour à la réservation
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      {heading}
      <p className="text-small text-secondary">
        {renterSide
          ? 'Votre avis aide les autres locataires à choisir.'
          : 'Votre avis aide les autres loueurs à répondre à ses demandes ; il n’est pas public.'}{' '}
        Il sera publié en même temps que celui de {state.subject}, ou le{' '}
        {formatDeadline(state.writeBy!)} au plus tard. Une fois envoyé, il ne peut plus être
        modifié.
      </p>
      <Card title="Vos notes">
        <div className="flex flex-col gap-3">
          <StarInput
            label="Note générale"
            value={ratings.rating}
            onChange={(rating) => setRatings({ ...ratings, rating })}
            error={errors.fields.rating}
          />
          {CRITERIA.map((key) => (
            <StarInput
              key={key}
              label={labels[key]}
              value={ratings[key]}
              onChange={(value) => setRatings({ ...ratings, [key]: value })}
              error={errors.fields[key]}
            />
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={commentId} className="text-small font-medium">
            Votre commentaire (facultatif)
          </label>
          <textarea
            id={commentId}
            rows={5}
            maxLength={COMMENT_MAX}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            aria-invalid={errors.fields.comment ? true : undefined}
            aria-describedby={`${commentId}-help`}
            className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
          />
          {errors.fields.comment && (
            <p className="text-small text-danger">{errors.fields.comment}</p>
          )}
          <p id={`${commentId}-help`} className="text-caption text-secondary">
            {comment.length} / {COMMENT_MAX} caractères. Sans numéro de téléphone, adresse e-mail ni
            lien : les échanges passent par Dohoun.
          </p>
        </div>
      </Card>
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" disabled={busy}>
          {busy ? 'Envoi…' : 'Envoyer mon avis'}
        </Button>
        <Link href={backHref} className={buttonClasses({ variant: 'secondary' })}>
          Plus tard
        </Link>
      </div>
    </form>
  );
}
