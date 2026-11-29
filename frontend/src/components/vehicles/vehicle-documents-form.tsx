'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { DocumentSlot } from '@/components/verification/document-slot';
import type { FormErrors } from '@/lib/api/errors';
import type { components } from '@/lib/api/schema';

export type VehicleDocumentsBody = components['schemas']['SubmitVehicleRequest'];
type DocumentRole = VehicleDocumentsBody['documents'][number]['role'];

const SLOTS: { role: DocumentRole; label: string; hint: string; optional?: boolean }[] = [
  { role: 'REGISTRATION_CERTIFICATE', label: 'Carte grise', hint: 'Recto et verso lisibles.' },
  { role: 'INSURANCE', label: 'Attestation d’assurance', hint: 'En cours de validité.' },
  { role: 'TECHNICAL_INSPECTION', label: 'Visite technique', hint: 'En cours de validité.' },
  {
    role: 'POWER_OF_ATTORNEY',
    label: 'Procuration',
    hint: 'Seulement si la carte grise est au nom d’une autre personne.',
    optional: true,
  },
];

const today = () => new Date().toISOString().slice(0, 10);

export function VehicleDocumentsForm({
  submitLabel,
  disabled = false,
  onSubmit,
}: {
  submitLabel: string;
  disabled?: boolean;
  onSubmit: (body: VehicleDocumentsBody) => Promise<FormErrors | null>;
}) {
  const [files, setFiles] = useState<Partial<Record<DocumentRole, string>>>({});
  const [dates, setDates] = useState({ insuranceExpiresOn: '', inspectionExpiresOn: '' });
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    for (const slot of SLOTS) {
      if (!slot.optional && !files[slot.role]) fields[slot.role] = 'Ajoutez ce document.';
    }
    for (const field of ['insuranceExpiresOn', 'inspectionExpiresOn'] as const) {
      if (!dates[field]) fields[field] = 'Saisissez la date d’expiration.';
      else if (dates[field] < today()) fields[field] = 'Ce document est expiré.';
    }
    if (Object.keys(fields).length > 0) return setErrors({ fields });

    setBusy(true);
    const result = await onSubmit({
      ...dates,
      documents: SLOTS.flatMap((slot) => {
        const fileId = files[slot.role];
        return fileId ? [{ role: slot.role, fileId }] : [];
      }),
    });
    setBusy(false);
    setErrors(result ?? { fields: {} });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <div className="grid gap-3 sm:grid-cols-2">
        {SLOTS.map((slot) => (
          <DocumentSlot
            key={slot.role}
            label={slot.label}
            hint={slot.hint}
            optional={slot.optional}
            purpose="VEHICLE_DOCUMENT"
            allowPdf
            error={errors.fields[slot.role]}
            onUploaded={(fileId) =>
              setFiles((current) => ({ ...current, [slot.role]: fileId ?? undefined }))
            }
          />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Assurance valable jusqu’au"
          type="date"
          required
          min={today()}
          value={dates.insuranceExpiresOn}
          onChange={(event) => setDates((d) => ({ ...d, insuranceExpiresOn: event.target.value }))}
          error={errors.fields.insuranceExpiresOn}
        />
        <TextField
          label="Visite technique valable jusqu’au"
          type="date"
          required
          min={today()}
          value={dates.inspectionExpiresOn}
          onChange={(event) => setDates((d) => ({ ...d, inspectionExpiresOn: event.target.value }))}
          error={errors.fields.inspectionExpiresOn}
        />
      </div>
      <Button type="submit" loading={busy} disabled={disabled} className="w-fit">
        {submitLabel}
      </Button>
    </form>
  );
}
