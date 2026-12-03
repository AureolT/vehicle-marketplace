'use client';

import { type FormEvent, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage, toFormErrors } from '@/lib/api/errors';
import { formatDeadline } from '@/lib/bookings';
import { cx } from '@/lib/cx';
import {
  DISPUTE_TEXT_MAX,
  type Dispute,
  type DisputeDecision,
  disputeReasonLabels,
  disputeStatusLabels,
  disputeStatusTones,
  writeDisputeMessage,
} from '@/lib/disputes';
import { formatDateTime } from '@/lib/labels';
import { formatFcfa } from '@/lib/vehicles';
import { AttachmentPicker } from './attachment-picker';

const tones = {
  neutral: 'bg-subtle text-secondary',
  accent: 'bg-accent-subtle text-primary',
  success: 'bg-success-subtle text-success',
} as const;

export function DisputeStatusBadge({ status }: { status: Dispute['status'] }) {
  return (
    <span
      className={cx(
        'inline-flex w-fit items-center rounded-sm px-2 py-0.5 text-caption font-medium',
        tones[disputeStatusTones[status]],
      )}
    >
      {disputeStatusLabels[status]}
    </span>
  );
}

type Side = 'RENTER' | 'OWNER';
// L'opératrice voit tous les montants et le rôle de chaque auteur.
export type Viewer = Side | 'OPERATOR';
type StepState = 'done' | 'current' | 'todo';

// Avancement : signalement, réponse de l'autre partie (48 h), analyse par Dohoun, décision.
function progress(dispute: Dispute, side: Side) {
  const mine = dispute.openedBy === side;
  const other = side === 'RENTER' ? 'du loueur' : 'du locataire';
  const resolved = dispute.status === 'RESOLVED';
  const steps: { title: string; detail?: string; state: StepState }[] = [
    {
      title: mine ? 'Litige ouvert par vous' : 'Litige ouvert',
      detail: formatDateTime(dispute.createdAt),
      state: 'done',
    },
    {
      title: mine ? `Réponse ${other}` : 'Votre réponse',
      detail: dispute.respondedAt
        ? formatDateTime(dispute.respondedAt)
        : dispute.status === 'OPEN'
          ? `Attendue avant le ${formatDeadline(dispute.respondBy)}`
          : 'Pas de réponse dans le délai',
      state: dispute.status === 'OPEN' ? 'current' : 'done',
    },
    {
      title: 'Analyse par Dohoun',
      detail:
        dispute.status === 'IN_REVIEW' || dispute.status === 'OPEN'
          ? `Décision visée avant le ${formatDeadline(dispute.decideBy)}`
          : undefined,
      state: dispute.status === 'IN_REVIEW' ? 'current' : resolved ? 'done' : 'todo',
    },
    {
      title: 'Décision',
      detail: dispute.decision ? formatDateTime(dispute.decision.resolvedAt) : undefined,
      state: resolved ? 'done' : 'todo',
    },
  ];
  return steps;
}

function Progress({ dispute, side }: { dispute: Dispute; side: Side }) {
  if (dispute.status === 'WITHDRAWN') {
    return (
      <p className="text-small text-secondary">
        Litige retiré le {formatDateTime(dispute.withdrawnAt ?? dispute.createdAt)}.
      </p>
    );
  }
  return (
    <ol className="flex flex-col gap-2" aria-label="Avancement">
      {progress(dispute, side).map((step) => (
        <li key={step.title} className="flex items-start gap-3">
          <span
            aria-hidden
            className={cx(
              'mt-1.5 size-2.5 shrink-0 rounded-full',
              step.state === 'done' && 'bg-brand',
              step.state === 'current' && 'bg-accent',
              step.state === 'todo' && 'border border-strong',
            )}
          />
          <span className="flex flex-col">
            <span
              className={cx('text-small font-medium', step.state === 'todo' && 'text-secondary')}
            >
              {step.title}
              {step.state === 'current' && <span className="sr-only"> (en cours)</span>}
            </span>
            {step.detail && <span className="text-caption text-secondary">{step.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

// Montants décidés, vus par chaque partie : les lignes à zéro ou réservées au loueur sont omises.
function decisionLines(decision: DisputeDecision, side: Viewer) {
  const lines: [string, number | null][] =
    side === 'OPERATOR'
      ? [
          ['Caution versée au loueur', decision.depositToOwnerAmount],
          ['Caution rendue au locataire', decision.depositToRenterAmount],
          ['Remboursé au locataire sur le prix', decision.renterRefundAmount],
          ['Commission rendue par Dohoun', decision.commissionRefundAmount],
          ['Retiré des versements retenus', decision.payoutReductionAmount],
          ['Dette du loueur', decision.ownerDebtAmount],
          ['Versé au loueur (locataire absent)', decision.ownerPayoutAmount],
        ]
      : side === 'RENTER'
        ? [
            ['Caution rendue', decision.depositToRenterAmount],
            ['Caution versée au loueur', decision.depositToOwnerAmount],
            ['Remboursement sur le prix', decision.renterRefundAmount],
          ]
        : [
            ['Caution versée pour vous', decision.depositToOwnerAmount],
            ['Caution rendue au locataire', decision.depositToRenterAmount],
            ['Remboursé au locataire sur le prix', decision.renterRefundAmount],
            ['Versé pour le locataire absent', decision.ownerPayoutAmount],
            ['Retiré de vos versements retenus', decision.payoutReductionAmount],
            ['Retenu sur vos prochains versements', decision.ownerDebtAmount],
            ['Commission rendue par Dohoun', decision.commissionRefundAmount],
          ];
  return lines.filter((line): line is [string, number] => (line[1] ?? 0) > 0);
}

export function Decision({ decision, side }: { decision: DisputeDecision; side: Viewer }) {
  const lines = decisionLines(decision, side);
  return (
    <div className="flex flex-col gap-2 rounded-md bg-subtle px-4 py-3">
      <h3 className="text-small font-semibold">Décision de Dohoun</h3>
      <p className="text-small whitespace-pre-line">{decision.text}</p>
      {lines.length > 0 && (
        <dl className="flex flex-col gap-1">
          {lines.map(([label, amount]) => (
            <div key={label} className="flex justify-between gap-4 text-small">
              <dt className="text-secondary">{label}</dt>
              <dd className="font-medium">{formatFcfa(amount)}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-caption text-secondary">
        Les versements et remboursements partent dans les jours qui suivent la décision.
      </p>
    </div>
  );
}

const roleLabels = { RENTER: 'locataire', OWNER: 'loueur', OPERATOR: 'équipe' } as const;

export function Messages({ dispute, viewer }: { dispute: Dispute; viewer: Viewer }) {
  return (
    <ul className="flex flex-col gap-3" aria-label="Échanges">
      {dispute.messages.map((message) => (
        <li
          key={message.id}
          className={cx(
            'flex flex-col gap-1 rounded-md px-4 py-3',
            message.authorRole === 'OPERATOR'
              ? 'bg-info-subtle'
              : message.mine
                ? 'bg-accent-subtle'
                : 'bg-subtle',
          )}
        >
          <span className="text-caption text-secondary">
            <span className="font-medium text-primary">
              {message.mine
                ? 'Vous'
                : message.authorRole === 'OPERATOR'
                  ? 'Dohoun · Équipe'
                  : message.author}
              {viewer === 'OPERATOR' && message.authorRole !== 'OPERATOR' && (
                <span className="font-normal text-secondary">
                  {' '}
                  ({roleLabels[message.authorRole]})
                </span>
              )}
            </span>{' '}
            · {formatDateTime(message.createdAt)}
          </span>
          <p className="text-small whitespace-pre-line">{message.body}</p>
          {message.files.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {message.files.map((file, index) => (
                <li key={file.id}>
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-small font-medium text-brand underline underline-offset-4"
                  >
                    {file.contentType === 'application/pdf'
                      ? `Document ${index + 1} (PDF)`
                      : `Photo ${index + 1}`}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Reply({
  dispute,
  onChanged,
}: {
  dispute: Dispute;
  onChanged: (next: Dispute) => void;
}) {
  const bodyId = useId();
  const toast = useToast();
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<{ form?: string; fields: Record<string, string> }>({
    fields: {},
  });
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) {
      setErrors({ fields: { body: 'Écrivez votre message.' } });
      return;
    }
    setBusy(true);
    setErrors({ fields: {} });
    const result = await writeDisputeMessage(dispute.id, body.trim(), files);
    setBusy(false);
    if (result.ok) {
      setBody('');
      setFiles([]);
      onChanged(result.data);
      toast('Message envoyé.');
      return;
    }
    setErrors(toFormErrors(result.error, ['body', 'files']));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <label htmlFor={bodyId} className="text-small font-medium">
        Ajouter un message
      </label>
      <textarea
        id={bodyId}
        rows={3}
        maxLength={DISPUTE_TEXT_MAX}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        aria-invalid={errors.fields.body ? true : undefined}
        className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
      />
      {errors.fields.body && <p className="text-small text-danger">{errors.fields.body}</p>}
      <AttachmentPicker files={files} onChange={setFiles} error={errors.fields.files} />
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <Button type="submit" variant="secondary" disabled={busy} className="w-fit">
        {busy ? 'Envoi…' : 'Envoyer'}
      </Button>
    </form>
  );
}

function Withdraw({
  dispute,
  side,
  onChanged,
}: {
  dispute: Dispute;
  side: Side;
  onChanged: (next: Dispute) => void;
}) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function withdraw() {
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/disputes/{id}/withdraw', { params: { path: { id: dispute.id } } }),
    );
    setBusy(false);
    if (result.ok) {
      onChanged(result.data);
      toast('Litige retiré.');
      return;
    }
    setError(apiMessage(result.error));
  }

  if (!confirming) {
    return (
      <Button variant="secondary" className="w-fit" onClick={() => setConfirming(true)}>
        Retirer le litige
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-md border border-default px-4 py-3">
      <p className="text-small">
        {side === 'RENTER' && dispute.reason === 'DEPOSIT' && dispute.contestedAmount > 0
          ? `En retirant le litige, vous acceptez la retenue de ${formatFcfa(dispute.contestedAmount)} sur la caution. `
          : 'Le litige sera clos sans décision de Dohoun. '}
        Ce retrait est définitif.
      </p>
      {error && <FormAlert>{error}</FormAlert>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button disabled={busy} onClick={() => void withdraw()}>
          {busy ? 'Retrait…' : 'Confirmer le retrait'}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
          Garder le litige
        </Button>
      </div>
    </div>
  );
}

// Un litige : avancement, décision, échanges avec l'autre partie et Dohoun, réponse et retrait.
export function DisputeThread({
  dispute,
  side,
  onChanged,
}: {
  dispute: Dispute;
  side: Side;
  onChanged: (next: Dispute) => void;
}) {
  const awaitingMe = dispute.status === 'OPEN' && dispute.openedBy !== side;
  return (
    <Card
      title={`Litige ${dispute.reference}`}
      description={`${disputeReasonLabels[dispute.reason]}${dispute.automatic ? ' · ouvert par la contestation de la retenue' : ''}`}
    >
      <div className="flex flex-wrap gap-2">
        <DisputeStatusBadge status={dispute.status} />
        {dispute.contestedAmount > 0 && (
          <span className="inline-flex w-fit items-center rounded-sm bg-subtle px-2 py-0.5 text-caption font-medium text-secondary">
            Montant contesté : {formatFcfa(dispute.contestedAmount)}
          </span>
        )}
      </div>
      {awaitingMe && (
        <FormAlert tone="info">
          Répondez avant le {formatDeadline(dispute.respondBy)} : sans réponse, Dohoun décide à
          partir des états des lieux, du contrat et des échanges.
        </FormAlert>
      )}
      <Progress dispute={dispute} side={side} />
      {dispute.decision && <Decision decision={dispute.decision} side={side} />}
      <Messages dispute={dispute} viewer={side} />
      {dispute.canWrite && <Reply dispute={dispute} onChanged={onChanged} />}
      {dispute.canWithdraw && <Withdraw dispute={dispute} side={side} onChanged={onChanged} />}
    </Card>
  );
}
