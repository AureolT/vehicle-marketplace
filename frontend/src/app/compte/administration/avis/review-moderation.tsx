'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { Stars } from '@/components/reviews/stars';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { adminDisputePath, type AdminReview, type AdminReviewPage } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { dayLabel } from '@/lib/calendar';
import { cx } from '@/lib/cx';
import { formatDateTime } from '@/lib/labels';

type State = 'reported' | 'hidden';
type Action = 'KEEP' | 'MASK_PASSAGE' | 'HIDE';
type Errors = { form?: string; fields: Record<string, string> };

const TABS: { value: State; label: string }[] = [
  { value: 'reported', label: 'Signalés' },
  { value: 'hidden', label: 'Masqués' },
];

const ACTIONS: { value: Action; label: string; hint: string }[] = [
  { value: 'KEEP', label: 'Conserver l’avis', hint: 'Il respecte les règles et reste publié.' },
  {
    value: 'MASK_PASSAGE',
    label: 'Retirer un passage',
    hint: 'Le passage est remplacé par « [passage retiré par la modération] » ; les notes restent.',
  },
  {
    value: 'HIDE',
    label: 'Masquer l’avis',
    hint: 'Il n’apparaît plus et ne compte plus dans les moyennes ; son auteur le voit encore.',
  },
];

const textareaClass =
  'rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus';

function ModerateForm({ review, onDone }: { review: AdminReview; onDone: () => void }) {
  const toast = useToast();
  const passageId = useId();
  const [action, setAction] = useState<Action | null>(null);
  const [passage, setPassage] = useState('');
  const [errors, setErrors] = useState<Errors>({ fields: {} });
  const [busy, setBusy] = useState(false);
  const shown = review.moderatedComment ?? review.comment ?? '';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return setErrors({ fields: { action: 'Choisissez une décision.' } });
    const excerpt = passage.trim();
    if (action === 'MASK_PASSAGE' && (!excerpt || !shown.includes(excerpt))) {
      return setErrors({
        fields: { passage: 'Copiez le passage exact, tel qu’il figure dans le commentaire.' },
      });
    }
    setBusy(true);
    setErrors({ fields: {} });
    const result = await call(
      api.POST('/api/v1/admin/reviews/{id}/moderation', {
        params: { path: { id: review.id } },
        body: action === 'MASK_PASSAGE' ? { action, passage: excerpt } : { action },
      }),
    );
    setBusy(false);
    if (result.ok) {
      toast(
        action === 'KEEP'
          ? 'Avis conservé, signalements clos.'
          : action === 'HIDE'
            ? 'Avis masqué.'
            : 'Passage retiré.',
      );
      onDone();
      return;
    }
    setErrors(toFormErrors(result.error, ['passage']));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-small font-medium">Décision</legend>
        {ACTIONS.filter((choice) => choice.value !== 'MASK_PASSAGE' || shown).map((choice) => (
          <label
            key={choice.value}
            className="flex cursor-pointer items-start gap-3 rounded-md border border-default px-3 py-2 has-[:checked]:border-brand has-[:checked]:bg-brand-subtle"
          >
            <input
              type="radio"
              name={`action-${review.id}`}
              value={choice.value}
              checked={action === choice.value}
              onChange={() => setAction(choice.value)}
              className="mt-1"
            />
            <span className="flex flex-col">
              <span className="text-small font-medium">{choice.label}</span>
              <span className="text-caption text-secondary">{choice.hint}</span>
            </span>
          </label>
        ))}
        {errors.fields.action && <p className="text-small text-danger">{errors.fields.action}</p>}
      </fieldset>
      {action === 'MASK_PASSAGE' && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={passageId} className="text-small font-medium">
            Passage à retirer
          </label>
          <textarea
            id={passageId}
            rows={2}
            maxLength={1000}
            value={passage}
            onChange={(event) => setPassage(event.target.value)}
            aria-invalid={errors.fields.passage ? true : undefined}
            className={textareaClass}
          />
          {errors.fields.passage && (
            <p className="text-small text-danger">{errors.fields.passage}</p>
          )}
        </div>
      )}
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <Button type="submit" size="sm" className="w-fit" loading={busy}>
        Appliquer
      </Button>
    </form>
  );
}

function RestoreForm({ review, onDone }: { review: AdminReview; onDone: () => void }) {
  const toast = useToast();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim().length < 3) {
      return setErrors({ fields: { reason: 'Indiquez pourquoi l’avis est rétabli.' } });
    }
    setBusy(true);
    setErrors({ fields: {} });
    const result = await call(
      api.POST('/api/v1/admin/reviews/{id}/restore', {
        params: { path: { id: review.id } },
        body: { reason: reason.trim() },
      }),
    );
    setBusy(false);
    if (result.ok) {
      toast('Avis rétabli.');
      onDone();
      return;
    }
    setErrors(toFormErrors(result.error, ['reason']));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <label htmlFor={reasonId} className="text-small font-medium">
        Motif du rétablissement (journal d’audit)
      </label>
      <textarea
        id={reasonId}
        rows={2}
        maxLength={500}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        aria-invalid={errors.fields.reason ? true : undefined}
        className={textareaClass}
      />
      {errors.fields.reason && <p className="text-small text-danger">{errors.fields.reason}</p>}
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <Button type="submit" variant="secondary" size="sm" className="w-fit" loading={busy}>
        Rétablir l’avis
      </Button>
    </form>
  );
}

function ReviewCard({
  review,
  state,
  onDone,
}: {
  review: AdminReview;
  state: State;
  onDone: () => void;
}) {
  const { booking } = review;
  const open = review.reports.filter((report) => !report.resolvedAt);
  return (
    <Card
      title={`${review.author} sur ${review.subject}`}
      description={`${review.side === 'RENTER' ? 'Avis du locataire' : 'Avis du loueur'} · ${booking.vehicle} · ${booking.reference}, du ${dayLabel(booking.startsOn)} au ${dayLabel(booking.endsOn)}`}
    >
      <blockquote className="flex flex-col gap-2 rounded-md bg-subtle px-4 py-3">
        <Stars value={review.rating} label="Note générale" />
        {review.moderatedComment !== null ? (
          <>
            <p className="text-small whitespace-pre-line">{review.moderatedComment}</p>
            <details className="text-caption text-secondary">
              <summary className="cursor-pointer">Commentaire d’origine</summary>
              <p className="mt-1 whitespace-pre-line">{review.comment}</p>
            </details>
          </>
        ) : (
          review.comment && <p className="text-small whitespace-pre-line">{review.comment}</p>
        )}
        {!review.comment && <p className="text-small text-secondary">Sans commentaire.</p>}
      </blockquote>
      {state === 'hidden' && review.hiddenAt && (
        <p className="text-small text-secondary">Masqué le {formatDateTime(review.hiddenAt)}.</p>
      )}
      {(state === 'reported' ? open : review.reports).length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Signalements">
          {(state === 'reported' ? open : review.reports).map((report) => (
            <li key={report.id} className="text-small">
              <span className="font-medium">{report.reasonLabel}</span>
              <span className="text-secondary">
                {' '}
                · signalé par {report.reporter} le {formatDateTime(report.createdAt)}
              </span>
              {report.comment && <p className="text-secondary">« {report.comment} »</p>}
            </li>
          ))}
        </ul>
      )}
      {booking.disputes.length > 0 && (
        <p className="text-small">
          Litige sur cette location :{' '}
          {booking.disputes.map((dispute, index) => (
            <span key={dispute.id}>
              {index > 0 && ', '}
              <Link
                href={adminDisputePath(dispute.id)}
                className="font-medium text-brand underline underline-offset-4"
              >
                {dispute.reference}
              </Link>
            </span>
          ))}
        </p>
      )}
      {state === 'reported' ? (
        <ModerateForm review={review} onDone={onDone} />
      ) : (
        <RestoreForm review={review} onDone={onDone} />
      )}
    </Card>
  );
}

// Avis signalés (CU-ADM-02) : conserver, retirer un passage ou masquer ; puis les avis masqués, qu'on
// peut rétablir. Un avis n'est jamais masqué parce qu'il est négatif.
export function ReviewModeration() {
  const [state, setState] = useState<State>('reported');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminReviewPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    void call(api.GET('/api/v1/admin/reviews', { params: { query: { state, page } } })).then(
      (result) => {
        if (!current) return;
        if (!result.ok) return setFailed(true);
        setData(result.data);
      },
    );
    return () => {
      current = false;
    };
  }, [state, page, version]);

  const pages = data ? Math.max(Math.ceil(data.total / data.pageSize), 1) : 1;
  // Après une décision, la page est rechargée : l'avis traité sort de la file.
  const reload = () => {
    if (data && data.data.length === 1 && page > 1) setPage(page - 1);
    else setVersion((value) => value + 1);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Avis</h1>
        <p className="text-body text-secondary">
          Un avis n’est modéré que s’il enfreint les règles (insultes, données personnelles, hors
          sujet, faux avis), jamais parce qu’il est négatif. L’auteur, la personne notée et ceux qui
          ont signalé sont prévenus.
        </p>
      </div>
      <div role="tablist" aria-label="Avis" className="flex gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={state === tab.value}
            onClick={() => {
              if (tab.value === state) return;
              setData(null);
              setPage(1);
              setState(tab.value);
            }}
            className={cx(
              'rounded-md px-3 py-2 text-small font-medium',
              'focus-visible:outline-2 focus-visible:outline-focus',
              state === tab.value ? 'bg-brand-subtle text-brand' : 'text-secondary hover:bg-subtle',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {failed && <FormAlert>Impossible de charger les avis. Réessayez plus tard.</FormAlert>}
      {!failed && !data && <p className="text-body text-secondary">Chargement…</p>}
      {data && data.data.length === 0 && (
        <p className="text-body text-secondary">
          {state === 'reported' ? 'Aucun signalement à traiter.' : 'Aucun avis masqué.'}
        </p>
      )}
      {data?.data.map((review) => (
        <ReviewCard key={review.id} review={review} state={state} onDone={reload} />
      ))}
      {pages > 1 && (
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Page précédente
          </Button>
          <span className="text-small text-secondary">
            Page {page} sur {pages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Page suivante
          </Button>
        </div>
      )}
    </div>
  );
}
