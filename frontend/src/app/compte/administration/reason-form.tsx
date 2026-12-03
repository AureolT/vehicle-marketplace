'use client';

import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import type { CallResult } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';

export const REASON_MIN = 3;
export const REASON_MAX = 500;

// Action de l'opératrice avec un motif obligatoire (3 à 500 caractères), conservé au journal d'audit.
export function ReasonForm<T>({
  label,
  submitLabel,
  notice,
  onSubmit,
  onDone,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  notice?: ReactNode;
  onSubmit: (reason: string) => Promise<CallResult<T>>;
  onDone: (result: T) => void;
  onCancel: () => void;
}) {
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ form?: string; fields: Record<string, string> }>({
    fields: {},
  });
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reason.trim().length < REASON_MIN) {
      return setErrors({ fields: { reason: `Motif de ${REASON_MIN} caractères au moins.` } });
    }
    setBusy(true);
    setErrors({ fields: {} });
    const result = await onSubmit(reason.trim());
    setBusy(false);
    if (result.ok) return onDone(result.data);
    setErrors(toFormErrors(result.error, ['reason']));
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-2 rounded-md border border-default px-3 py-3"
    >
      {notice && <p className="text-small text-secondary">{notice}</p>}
      <label htmlFor={reasonId} className="text-small font-medium">
        {label}
      </label>
      <textarea
        id={reasonId}
        rows={2}
        maxLength={REASON_MAX}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        aria-invalid={errors.fields.reason ? true : undefined}
        className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
      />
      {errors.fields.reason && <p className="text-small text-danger">{errors.fields.reason}</p>}
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="sm" loading={busy}>
          {submitLabel}
        </Button>
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
