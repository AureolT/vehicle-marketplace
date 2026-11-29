'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { DocumentSlot } from '@/components/verification/document-slot';
import { type Agency, api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import type { components } from '@/lib/api/schema';
import { formatDateTime, rejectionReasonLabels } from '@/lib/labels';

type AgencyVerification = components['schemas']['AgencyVerification'];

const SLOTS = [
  {
    role: 'RCCM' as const,
    label: 'RCCM',
    hint: 'Extrait du registre du commerce au nom de l’agence (photo ou PDF).',
  },
  {
    role: 'IFU' as const,
    label: 'IFU',
    hint: 'Attestation d’identifiant fiscal unique (photo ou PDF).',
  },
];

export function AgencyVerificationCard({
  agency,
  onVerified,
}: {
  agency: Agency;
  onVerified: () => void;
}) {
  const [verification, setVerification] = useState<AgencyVerification | null>(null);
  const [reloads, setReloads] = useState(0);
  const isOwner = agency.myRoles.includes('OWNER');

  useEffect(() => {
    void call(
      api.GET('/api/v1/agencies/{id}/verification', { params: { path: { id: agency.id } } }),
    ).then((result) => {
      if (!result.ok) return;
      setVerification(result.data);
      if (result.data.agencyStatus === 'VERIFIED' && agency.status !== 'VERIFIED') onVerified();
    });
  }, [agency.id, agency.status, onVerified, reloads]);

  if (!verification) return null;
  const latest = verification.latestRequest;
  const identityReady =
    verification.ownerIdentityStatus === 'PENDING' ||
    verification.ownerIdentityStatus === 'VERIFIED';

  return (
    <Card
      id="verification"
      title="Vérification de l’agence"
      description="Une agence ne peut publier de véhicules qu’une fois vérifiée : pièce d’identité du titulaire, puis RCCM et IFU."
    >
      {verification.agencyStatus === 'VERIFIED' ? (
        <FormAlert tone="success">Agence vérifiée.</FormAlert>
      ) : latest?.status === 'PENDING' ? (
        <FormAlert tone="info">
          Dossier envoyé le {formatDateTime(latest.submittedAt)}, en cours de vérification.
        </FormAlert>
      ) : (
        <>
          {latest?.status === 'REJECTED' && (
            <FormAlert>
              Dossier refusé :{' '}
              {latest.rejectionReason && rejectionReasonLabels[latest.rejectionReason]}.
              {latest.reviewerNote && ` « ${latest.reviewerNote} »`} Envoyez de nouveaux documents.
            </FormAlert>
          )}
          {!isOwner ? (
            <p className="text-small text-secondary">
              Seul le titulaire de l’agence peut envoyer le dossier de vérification.
            </p>
          ) : !identityReady ? (
            <p className="text-small text-secondary">
              Commencez par{' '}
              <Link
                href="/compte/verification#identite"
                className="font-medium text-brand underline underline-offset-4"
              >
                faire vérifier votre pièce d’identité
              </Link>{' '}
              : elle est exigée du titulaire avant le dossier de l’agence.
            </p>
          ) : (
            <SubmitAgencyDocuments
              agencyId={agency.id}
              onSubmitted={() => setReloads((count) => count + 1)}
            />
          )}
        </>
      )}
    </Card>
  );
}

function SubmitAgencyDocuments({
  agencyId,
  onSubmitted,
}: {
  agencyId: string;
  onSubmitted: () => void;
}) {
  const toast = useToast();
  const [files, setFiles] = useState<Partial<Record<'RCCM' | 'IFU', string>>>({});
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    for (const slot of SLOTS) if (!files[slot.role]) fields[slot.role] = 'Ajoutez ce document.';
    if (Object.keys(fields).length > 0) return setErrors({ fields });

    setBusy(true);
    const result = await call(
      api.POST('/api/v1/agencies/{id}/verification', {
        params: { path: { id: agencyId } },
        body: {
          documents: SLOTS.map((slot) => ({ role: slot.role, fileId: files[slot.role] as string })),
        },
      }),
    );
    setBusy(false);
    if (!result.ok) return setErrors(toFormErrors(result.error));
    toast('Dossier de l’agence envoyé. Nous le vérifions au plus vite.');
    onSubmitted();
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
            purpose="AGENCY_DOCUMENT"
            allowPdf
            error={errors.fields[slot.role]}
            onUploaded={(fileId) =>
              setFiles((current) => ({ ...current, [slot.role]: fileId ?? undefined }))
            }
          />
        ))}
      </div>
      <Button type="submit" loading={busy} className="w-fit">
        Envoyer le dossier
      </Button>
    </form>
  );
}
