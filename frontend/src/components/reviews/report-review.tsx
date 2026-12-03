'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import {
  REPORT_COMMENT_MAX,
  reportReasonLabels,
  type Review,
  type ReviewReportReason,
} from '@/lib/reviews';

const REASONS = Object.keys(reportReasonLabels) as ReviewReportReason[];

// Signaler un avis (CU-AVI-03) : un motif et une précision facultative. L'avis reste visible jusqu'à la
// décision de l'opératrice ; le compte voit qu'il l'a signalé.
export function ReportReview({ review }: { review: Review }) {
  const router = useRouter();
  const pathname = usePathname();
  const commentId = useId();
  const [reported, setReported] = useState(review.reportedByMe);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReviewReportReason | ''>('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (reported) {
    return <p className="text-caption text-secondary">Vous avez signalé cet avis.</p>;
  }

  const toLogin = () => router.push(`/connexion?suite=${encodeURIComponent(pathname)}`);

  async function start() {
    const me = await call(api.GET('/api/v1/auth/me'));
    if (!me.ok && (me.error as { statusCode?: number } | undefined)?.statusCode === 401) {
      toLogin();
      return;
    }
    setOpen(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) {
      setError('Choisissez un motif.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/reviews/{id}/reports', {
        params: { path: { id: review.id } },
        body: { reason, comment: comment.trim() || null },
      }),
    );
    setBusy(false);
    const failure = result.ok
      ? undefined
      : (result.error as { statusCode?: number; code?: string } | undefined);
    if (result.ok || failure?.code === 'REVIEW_ALREADY_REPORTED') {
      setReported(true);
      return;
    }
    if (failure?.statusCode === 401) {
      toLogin();
      return;
    }
    setError(apiMessage(result.error));
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => void start()}
        className="w-fit text-caption text-secondary underline underline-offset-4 hover:text-brand"
      >
        Signaler
      </button>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Signaler cet avis"
      className="flex flex-col gap-3 rounded-md border border-default bg-subtle p-3"
    >
      <SelectField
        label="Motif"
        name="reason"
        value={reason}
        onChange={(event) => setReason(event.target.value as ReviewReportReason | '')}
        options={[
          { value: '', label: 'Choisir un motif' },
          ...REASONS.map((value) => ({ value, label: reportReasonLabels[value] })),
        ]}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={commentId} className="text-small font-medium">
          Précision (facultatif)
        </label>
        <textarea
          id={commentId}
          rows={2}
          maxLength={REPORT_COMMENT_MAX}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          className="rounded-md border border-strong bg-surface px-3 py-2 text-small text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
        />
      </div>
      <p className="text-caption text-secondary">
        L’avis reste en ligne pendant que l’équipe Dohoun l’examine. L’auteur ne sait pas qui l’a
        signalé.
      </p>
      {error && <FormAlert>{error}</FormAlert>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? 'Envoi…' : 'Signaler'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
