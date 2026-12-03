'use client';

import { type FormEvent, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import type { DecisionPreview, DisputeDossier } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { DISPUTE_TEXT_MAX } from '@/lib/disputes';
import { formatFcfa } from '@/lib/vehicles';

type Limits = DisputeDossier['limits'];
type Errors = { form?: string; fields: Record<string, string> };

const FIELDS = ['depositToOwnerAmount', 'renterRefundAmount', 'decision'] as const;

// « 25 000 » ou « 25000 » → 25000 ; null si ce n'est pas un montant entier positif.
function parseAmount(value: string): number | null {
  const digits = value.replace(/[\s  ]/g, '');
  return /^\d+$/.test(digits) ? Number(digits) : null;
}

function previewLines(preview: DecisionPreview, noShow: boolean): [string, number][] {
  const lines: [string, number][] = [
    ['Caution versée au loueur', preview.depositToOwnerAmount],
    ['Caution rendue au locataire', preview.depositToRenterAmount],
    ['Remboursé au locataire sur le prix', preview.renterRefundAmount],
  ];
  if (noShow) {
    lines.push(['Versé au loueur, commission déduite', preview.ownerPayoutAmount]);
  } else {
    lines.push(
      ['Commission rendue par Dohoun', preview.commissionRefundAmount],
      ['Retiré des versements retenus', preview.payoutReductionAmount],
      ['Dette du loueur, retenue sur ses prochains versements', preview.ownerDebtAmount],
    );
  }
  return lines;
}

// Décision de l'opératrice (CU-LIT-02) : part de la caution au loueur, remboursement au locataire et
// explication ; les montants sont calculés par l'API avant l'enregistrement.
export function DecisionForm({
  disputeId,
  limits,
  contestedAmount,
  onDecided,
  onClosed,
}: {
  disputeId: string;
  limits: Limits;
  contestedAmount: number;
  onDecided: (dossier: DisputeDossier) => void;
  onClosed: () => void;
}) {
  const textId = useId();
  const toast = useToast();
  const [deposit, setDeposit] = useState(String(limits.suggested.depositToOwnerAmount));
  const [refund, setRefund] = useState(String(limits.suggested.renterRefundAmount));
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<DecisionPreview | null>(null);
  const [errors, setErrors] = useState<Errors>({ fields: {} });
  const [busy, setBusy] = useState<'preview' | 'decide' | null>(null);

  const change = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPreview(null);
  };

  function amounts(): { depositToOwnerAmount: number; renterRefundAmount: number } | null {
    const depositToOwnerAmount = parseAmount(deposit);
    const renterRefundAmount = parseAmount(refund);
    const fields: Record<string, string> = {};
    if (depositToOwnerAmount === null) fields.depositToOwnerAmount = 'Saisissez un montant entier.';
    else if (depositToOwnerAmount > limits.depositHeld) {
      fields.depositToOwnerAmount = `${formatFcfa(limits.depositHeld)} au plus.`;
    }
    if (renterRefundAmount === null) fields.renterRefundAmount = 'Saisissez un montant entier.';
    else if (renterRefundAmount > limits.maxRenterRefund) {
      fields.renterRefundAmount = `${formatFcfa(limits.maxRenterRefund)} au plus.`;
    }
    if (
      Object.keys(fields).length > 0 ||
      depositToOwnerAmount === null ||
      renterRefundAmount === null
    ) {
      setErrors({ fields });
      return null;
    }
    return { depositToOwnerAmount, renterRefundAmount };
  }

  async function showPreview() {
    const body = amounts();
    if (!body) return;
    setBusy('preview');
    setErrors({ fields: {} });
    const result = await call(
      api.POST('/api/v1/admin/disputes/{id}/preview', {
        params: { path: { id: disputeId } },
        body,
      }),
    );
    setBusy(null);
    if (result.ok) return setPreview(result.data);
    setErrors(toFormErrors(result.error, FIELDS));
  }

  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = amounts();
    if (!body) return;
    if (!text.trim()) {
      setErrors({ fields: { decision: 'Expliquez la décision aux deux parties.' } });
      return;
    }
    setBusy('decide');
    setErrors({ fields: {} });
    const result = await call(
      api.POST('/api/v1/admin/disputes/{id}/decision', {
        params: { path: { id: disputeId } },
        body: { ...body, decision: text.trim() },
      }),
    );
    setBusy(null);
    if (result.ok) {
      toast('Décision enregistrée.');
      onDecided(result.data);
      return;
    }
    const code = (result.error as { code?: string } | undefined)?.code;
    if (code === 'DISPUTE_CLOSED') {
      toast('Ce litige est déjà clos.');
      onClosed();
      return;
    }
    setErrors(toFormErrors(result.error, FIELDS));
  }

  const quick: { label: string; deposit: number; refund: number }[] = [
    {
      label: limits.noShow ? 'Règle de l’annulation tardive' : 'Rien retenu ni remboursé',
      deposit: limits.suggested.depositToOwnerAmount,
      refund: limits.suggested.renterRefundAmount,
    },
    ...(contestedAmount > 0 && limits.depositHeld > 0
      ? [
          {
            label: 'Retenue demandée accordée',
            deposit: Math.min(contestedAmount, limits.depositHeld),
            refund: 0,
          },
        ]
      : []),
  ];

  return (
    <Card
      title="Décision"
      description="Définitive sur Dohoun : elle est notifiée aux deux parties, crée les virements et s’inscrit au journal d’audit."
    >
      <form onSubmit={decide} noValidate className="flex flex-col gap-4">
        {limits.noShow && (
          <FormAlert tone="info">
            Locataire absent : la réservation sera annulée. Ce qui n’est pas remboursé au locataire
            est versé au loueur, commission déduite.
          </FormAlert>
        )}
        <div className="flex flex-wrap gap-2" aria-label="Propositions">
          {quick.map((choice) => (
            <Button
              key={choice.label}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setDeposit(String(choice.deposit));
                setRefund(String(choice.refund));
                setPreview(null);
              }}
            >
              {choice.label}
            </Button>
          ))}
        </div>
        <TextField
          label="Part de la caution versée au loueur (FCFA)"
          inputMode="numeric"
          value={deposit}
          onChange={(event) => change(setDeposit)(event.target.value)}
          hint={`De 0 à ${formatFcfa(limits.depositHeld)} (caution encore conservée) ; le reste est rendu au locataire.`}
          error={errors.fields.depositToOwnerAmount}
        />
        <TextField
          label="Remboursement au locataire sur le prix (FCFA)"
          inputMode="numeric"
          value={refund}
          onChange={(event) => change(setRefund)(event.target.value)}
          hint={`De 0 à ${formatFcfa(limits.maxRenterRefund)}.${
            limits.noShow
              ? ''
              : ` Versements du loueur encore retenus : ${formatFcfa(limits.heldPayoutAmount)}.`
          }`}
          error={errors.fields.renterRefundAmount}
        />
        <Button
          type="button"
          variant="secondary"
          className="w-fit"
          loading={busy === 'preview'}
          onClick={() => void showPreview()}
        >
          Calculer les montants
        </Button>
        {preview && (
          <dl
            className="flex flex-col gap-1 rounded-md bg-subtle px-4 py-3"
            role="group"
            aria-label="Montants"
          >
            {previewLines(preview, limits.noShow).map(([label, amount]) => (
              <div key={label} className="flex justify-between gap-4 text-small">
                <dt className="text-secondary">{label}</dt>
                <dd className="font-medium">{formatFcfa(amount)}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={textId} className="text-small font-medium">
            Explication, lue par les deux parties
          </label>
          <textarea
            id={textId}
            rows={4}
            maxLength={DISPUTE_TEXT_MAX}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-invalid={errors.fields.decision ? true : undefined}
            className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
          />
          {errors.fields.decision && (
            <p className="text-small text-danger">{errors.fields.decision}</p>
          )}
        </div>
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        {!preview && (
          <p className="text-caption text-secondary">
            Calculez les montants pour les vérifier avant d’enregistrer.
          </p>
        )}
        <Button type="submit" className="w-fit" disabled={!preview} loading={busy === 'decide'}>
          Enregistrer la décision
        </Button>
      </form>
    </Card>
  );
}
