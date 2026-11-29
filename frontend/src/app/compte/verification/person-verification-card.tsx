'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { DocumentSlot } from '@/components/verification/document-slot';
import { VerificationStatusBadge } from '@/components/verification/verification-status';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import type { components } from '@/lib/api/schema';
import { documentTypeLabels, formatDate, rejectionReasonLabels } from '@/lib/labels';
import {
  canSubmit,
  type DocumentRole,
  IDENTITY_SLOTS,
  type IdentityDocumentType,
  type LicenseDocumentType,
  LICENSE_SLOTS,
  type PersonStatus,
  type SlotRule,
} from '@/lib/verification';

type Kind = 'IDENTITY' | 'DRIVER_LICENSE';
type SubmitIdentity = components['schemas']['SubmitIdentityVerification'];
type SubmitLicense = components['schemas']['SubmitDriverLicenseVerification'];

const CONFIG = {
  IDENTITY: {
    title: 'Pièce d’identité',
    description:
      'Exigée pour réserver un véhicule ou en publier un. Carte d’identité, CIP ou passeport en cours de validité.',
    slots: IDENTITY_SLOTS as Record<string, SlotRule[]>,
    purpose: 'IDENTITY_DOCUMENT' as const,
  },
  DRIVER_LICENSE: {
    title: 'Permis de conduire',
    description:
      'Exigé pour louer un véhicule sans chauffeur. Permis béninois ou international en cours de validité.',
    slots: LICENSE_SLOTS as Record<string, SlotRule[]>,
    purpose: 'DRIVER_LICENSE' as const,
  },
};

const today = () => new Date().toISOString().slice(0, 10);

export function PersonVerificationCard({
  kind,
  status,
  onSubmitted,
}: {
  kind: Kind;
  status: PersonStatus;
  onSubmitted: () => void;
}) {
  const config = CONFIG[kind];
  return (
    <Card
      id={kind === 'IDENTITY' ? 'identite' : 'permis'}
      title={config.title}
      description={config.description}
    >
      <div className="flex flex-wrap items-center gap-2 text-body">
        <span className="text-secondary">Statut :</span>
        <VerificationStatusBadge status={status.status} />
        {status.status === 'VERIFIED' && status.documentExpiresOn && (
          <span className="text-small text-secondary">
            jusqu’au {formatDate(status.documentExpiresOn)}
          </span>
        )}
      </div>
      {status.status === 'PENDING' && (
        <FormAlert tone="info">
          Votre pièce est en cours de vérification par notre équipe. Vous serez prévenu de la
          décision.
        </FormAlert>
      )}
      {status.status === 'REJECTED' && (
        <FormAlert>
          Refusée : {status.rejectionReason && rejectionReasonLabels[status.rejectionReason]}.
          {status.reviewerNote && ` « ${status.reviewerNote} »`} Vous pouvez envoyer une nouvelle
          pièce.
        </FormAlert>
      )}
      {status.status === 'EXPIRED' && (
        <FormAlert>Votre pièce a expiré : envoyez une pièce en cours de validité.</FormAlert>
      )}
      {canSubmit(status.status) && <SubmitForm kind={kind} onSubmitted={onSubmitted} />}
    </Card>
  );
}

function SubmitForm({ kind, onSubmitted }: { kind: Kind; onSubmitted: () => void }) {
  const config = CONFIG[kind];
  const toast = useToast();
  const types = Object.keys(config.slots);
  const [documentType, setDocumentType] = useState(types[0] as string);
  const [expiresOn, setExpiresOn] = useState('');
  const [files, setFiles] = useState<Partial<Record<DocumentRole, string>>>({});
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);
  const slots = config.slots[documentType] ?? [];

  function changeType(next: string) {
    setDocumentType(next);
    setFiles({});
    setErrors({ fields: {} });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    for (const slot of slots) {
      if (!slot.optional && !files[slot.role]) fields[slot.role] = 'Ajoutez cette photo.';
    }
    if (!expiresOn)
      fields.documentExpiresOn = 'Saisissez la date d’expiration inscrite sur la pièce.';
    else if (expiresOn < today()) fields.documentExpiresOn = 'Cette pièce est expirée.';
    if (Object.keys(fields).length > 0) return setErrors({ fields });

    setBusy(true);
    const documents = slots.flatMap((slot) => {
      const fileId = files[slot.role];
      return fileId ? [{ role: slot.role, fileId }] : [];
    });
    const result = await call(
      kind === 'IDENTITY'
        ? api.POST('/api/v1/verification/identity', {
            body: {
              documentType: documentType as IdentityDocumentType,
              documentExpiresOn: expiresOn,
              documents: documents as SubmitIdentity['documents'],
            },
          })
        : api.POST('/api/v1/verification/driver-license', {
            body: {
              documentType: documentType as LicenseDocumentType,
              documentExpiresOn: expiresOn,
              documents: documents as SubmitLicense['documents'],
            },
          }),
    );
    setBusy(false);
    if (!result.ok)
      return setErrors(toFormErrors(result.error, ['documentExpiresOn', 'documentType']));
    toast('Pièce envoyée. Nous la vérifions au plus vite.');
    onSubmitted();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <SelectField
        label="Type de pièce"
        options={types.map((type) => ({
          value: type,
          label: documentTypeLabels[type as keyof typeof documentTypeLabels],
        }))}
        value={documentType}
        onChange={(event) => changeType(event.target.value)}
        error={errors.fields.documentType}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {slots.map((slot) => (
          <DocumentSlot
            key={`${documentType}-${slot.role}`}
            label={slot.label}
            hint={slot.hint}
            optional={slot.optional}
            selfie={slot.role === 'SELFIE'}
            purpose={slot.role === 'SELFIE' ? 'SELFIE' : config.purpose}
            error={errors.fields[slot.role]}
            onUploaded={(fileId) =>
              setFiles((current) => ({ ...current, [slot.role]: fileId ?? undefined }))
            }
          />
        ))}
      </div>
      <TextField
        label="Date d’expiration"
        type="date"
        required
        min={today()}
        value={expiresOn}
        onChange={(event) => setExpiresOn(event.target.value)}
        hint="Telle qu’inscrite sur la pièce."
        error={errors.fields.documentExpiresOn}
        className="sm:w-64"
      />
      <Button type="submit" loading={busy} className="w-fit">
        Envoyer pour vérification
      </Button>
    </form>
  );
}
