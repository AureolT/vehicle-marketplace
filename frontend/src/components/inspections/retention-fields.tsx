'use client';

import { useId, useState } from 'react';
import { Card } from '@/components/ui/card';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { toFormErrors } from '@/lib/api/errors';
import { uploadInspectionFile } from '@/lib/api/upload';
import {
  type InspectionState,
  mileageNote,
  type RetentionReason,
  retentionReasonLabels,
} from '@/lib/inspections';
import { formatFcfa } from '@/lib/vehicles';
import { CaptureButton } from './capture-button';
import { PhotoTile } from './inspection-summary';

const textareaClasses =
  'rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus';

// Retour : retenue demandée sur la caution (montant, motif, explication, justificatif). Renvoie les
// champs à afficher et le morceau du corps de l'enregistrement (null s'il n'est pas valide).
export function useRetentionFields({
  bookingId,
  state,
  onChange,
}: {
  bookingId: string;
  state: InspectionState;
  onChange: (state: InspectionState) => void;
}) {
  const commentId = useId();
  const inspection = state.inspection;
  const deposit = inspection?.depositAmount ?? 0;
  const [enabled, setEnabled] = useState(!!inspection?.retention);
  const [amount, setAmount] = useState(inspection?.retention?.amount.toString() ?? '');
  const [reason, setReason] = useState<RetentionReason | ''>(inspection?.retention?.reason ?? '');
  const [comment, setComment] = useState(inspection?.retention?.comment ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const proof = inspection?.photos.find((photo) => photo.kind === 'RETENTION_PROOF');
  const mileage = mileageNote(state.mileage?.drivenKm ?? null, state.mileage?.includedKm ?? null);

  function body(): Record<string, unknown> | null {
    if (!enabled) return { retention: null };
    const next: Record<string, string> = {};
    const value = Number(amount.replace(/\s/g, ''));
    if (!Number.isInteger(value) || value < 1 || value > deposit) {
      next.amount = `Un montant entier entre 1 et ${formatFcfa(deposit)} (la caution).`;
    }
    if (!reason) next.reason = 'Choisissez un motif.';
    if (comment.trim().length < 3) next.comment = 'Expliquez la retenue (au moins 3 caractères).';
    setErrors(next);
    if (Object.keys(next).length > 0) return null;
    return { retention: { amount: value, reason, comment: comment.trim() } };
  }

  async function attach(file: File) {
    setUploading(true);
    setErrors((all) => ({ ...all, proof: '' }));
    const result = await uploadInspectionFile(bookingId, 'return', file, 'RETENTION_PROOF');
    setUploading(false);
    if (!result.ok) {
      const failure = toFormErrors(result.error, ['file']);
      return setErrors((all) => ({ ...all, proof: failure.fields.file ?? failure.form ?? '' }));
    }
    onChange(result.data);
  }

  const fields = (
    <Card
      title="Caution"
      description={
        deposit > 0
          ? `Caution de ${formatFcfa(deposit)}, conservée par Dohoun. Une retenue ne dépasse jamais la caution ; le locataire l’accepte ou la conteste sous 48 h.`
          : 'Pas de caution sur cette location : aucune retenue n’est possible.'
      }
    >
      {mileage && (
        <p className={mileage.ok ? 'text-small text-secondary' : 'text-small text-danger'}>
          Kilomètres parcourus : {mileage.text}.
        </p>
      )}
      {deposit > 0 && (
        <label className="inline-flex items-center gap-2 text-small font-medium">
          <input
            type="checkbox"
            checked={enabled}
            onChange={() => setEnabled(!enabled)}
            className="accent-brand size-4"
          />
          Demander une retenue sur la caution
        </label>
      )}
      {enabled && (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Montant retenu (FCFA)"
              inputMode="numeric"
              value={amount}
              error={errors.amount}
              onChange={(event) => setAmount(event.target.value.replace(/[^\d\s]/g, ''))}
            />
            <SelectField
              label="Motif"
              value={reason}
              error={errors.reason}
              onChange={(event) => setReason(event.target.value as RetentionReason)}
              options={[
                { value: '', label: 'Choisir un motif' },
                ...Object.entries(retentionReasonLabels).map(([value, label]) => ({
                  value,
                  label,
                })),
              ]}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={commentId} className="text-small font-medium">
              Explication
            </label>
            <textarea
              id={commentId}
              rows={2}
              maxLength={500}
              value={comment}
              aria-invalid={errors.comment ? true : undefined}
              onChange={(event) => setComment(event.target.value)}
              className={textareaClasses}
            />
            {errors.comment && <p className="text-small text-danger">{errors.comment}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-small font-medium">Justificatif (facultatif)</span>
            {proof && (
              <div className="w-40">
                <PhotoTile photo={proof} label="Justificatif" />
              </div>
            )}
            <CaptureButton
              label={
                uploading
                  ? 'Envoi…'
                  : proof
                    ? 'Remplacer le justificatif'
                    : 'Joindre un devis ou une facture'
              }
              ariaLabel="Justificatif de la retenue (photo ou PDF)"
              allowPdf
              disabled={uploading}
              onFile={(file) => void attach(file)}
            />
            {errors.proof && (
              <p role="alert" className="text-caption text-danger">
                {errors.proof}
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
  return { fields, body };
}
