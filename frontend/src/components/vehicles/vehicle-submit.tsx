'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { DocumentSlot } from '@/components/verification/document-slot';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import type { components } from '@/lib/api/schema';
import { useCurrentUser } from '@/lib/current-user';
import { photoViewLabels, REQUIRED_VIEWS, type Vehicle, type VehiclePhoto } from '@/lib/vehicles';

type DocumentRole = components['schemas']['SubmitVehicleRequest']['documents'][number]['role'];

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
const link = 'font-medium text-brand underline underline-offset-4';

export function VehicleSubmit({
  vehicle,
  photos,
  onSubmitted,
}: {
  vehicle: Vehicle;
  photos: VehiclePhoto[];
  onSubmitted: (vehicle: Vehicle) => void;
}) {
  const toast = useToast();
  const { agencies } = useCurrentUser();
  const [identityVerified, setIdentityVerified] = useState<boolean | null>(null);
  const [files, setFiles] = useState<Partial<Record<DocumentRole, string>>>({});
  const [dates, setDates] = useState({ insuranceExpiresOn: '', inspectionExpiresOn: '' });
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  const agency = vehicle.agencyId ? agencies.find((item) => item.id === vehicle.agencyId) : null;
  useEffect(() => {
    if (vehicle.agencyId) return;
    void call(api.GET('/api/v1/verification/me')).then((result) =>
      setIdentityVerified(result.ok && result.data.identity.status === 'VERIFIED'),
    );
  }, [vehicle.agencyId]);

  const publisherReady = vehicle.agencyId ? agency?.status === 'VERIFIED' : identityVerified;
  const missingViews = REQUIRED_VIEWS.filter((view) => !photos.some((p) => p.view === view));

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
    const result = await call(
      api.POST('/api/v1/vehicles/{id}/submit', {
        params: { path: { id: vehicle.id } },
        body: {
          ...dates,
          documents: SLOTS.flatMap((slot) => {
            const fileId = files[slot.role];
            return fileId ? [{ role: slot.role, fileId }] : [];
          }),
        },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      return setErrors(toFormErrors(result.error, ['insuranceExpiresOn', 'inspectionExpiresOn']));
    }
    toast('Annonce envoyée pour vérification. Vous serez prévenu de la décision.');
    onSubmitted(result.data);
  }

  return (
    <Card
      id="envoi"
      title="Envoyer pour vérification"
      description="Notre équipe vérifie les documents du véhicule avant de publier l’annonce. Ils restent privés."
    >
      <ul className="flex flex-col gap-1 text-small">
        <li>
          {publisherReady ? '✓ ' : '• '}
          {vehicle.agencyId ? (
            publisherReady ? (
              'Agence vérifiée'
            ) : (
              <>
                L’agence doit être vérifiée :{' '}
                <Link href={`/compte/agences/${vehicle.agencyId}#verification`} className={link}>
                  voir sa vérification
                </Link>
              </>
            )
          ) : publisherReady ? (
            'Pièce d’identité vérifiée'
          ) : (
            <>
              Votre pièce d’identité doit être vérifiée :{' '}
              <Link href="/compte/verification#identite" className={link}>
                la faire vérifier
              </Link>
            </>
          )}
        </li>
        <li>
          {missingViews.length === 0 ? '✓ Photos obligatoires ajoutées' : '• Photos à ajouter : '}
          {missingViews.map((view) => photoViewLabels[view]).join(', ')}
        </li>
      </ul>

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
            onChange={(event) =>
              setDates((d) => ({ ...d, insuranceExpiresOn: event.target.value }))
            }
            error={errors.fields.insuranceExpiresOn}
          />
          <TextField
            label="Visite technique valable jusqu’au"
            type="date"
            required
            min={today()}
            value={dates.inspectionExpiresOn}
            onChange={(event) =>
              setDates((d) => ({ ...d, inspectionExpiresOn: event.target.value }))
            }
            error={errors.fields.inspectionExpiresOn}
          />
        </div>
        <Button
          type="submit"
          loading={busy}
          disabled={!publisherReady || missingViews.length > 0}
          className="w-fit"
        >
          Envoyer pour vérification
        </Button>
      </form>
    </Card>
  );
}
