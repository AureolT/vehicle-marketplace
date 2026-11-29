'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { useToast } from '@/components/ui/toast';
import { api, call, type VerificationReviewDetail } from '@/lib/api/client';
import { toFormErrors, type FormErrors } from '@/lib/api/errors';
import { cx } from '@/lib/cx';
import {
  documentRoleLabels,
  documentTypeLabels,
  formatDate,
  formatDateTime,
  personVerificationLabels,
  rejectionReasonLabels,
  verificationKindLabels,
  verificationStatusLabels,
} from '@/lib/labels';

type Reason = keyof typeof rejectionReasonLabels;

const QUEUE = '/compte/administration/verifications';

const CHECKS: Record<VerificationReviewDetail['kind'], string[]> = {
  IDENTITY: [
    'La pièce est lisible, entière et fait partie des pièces acceptées.',
    'Le nom et le prénom correspondent au compte.',
    'La date d’expiration saisie est celle inscrite sur la pièce.',
    'Le selfie montre la même personne que la photo de la pièce.',
  ],
  DRIVER_LICENSE: [
    'Le permis est lisible, entier et béninois ou international.',
    'Le nom et le prénom correspondent au compte.',
    'La date d’expiration saisie est celle inscrite sur le permis.',
  ],
  AGENCY: [
    'Le RCCM et l’IFU sont lisibles et au nom de l’agence.',
    'La pièce d’identité du titulaire a été validée.',
  ],
  VEHICLE: [
    'La carte grise correspond au véhicule et à l’immatriculation indiqués.',
    'La carte grise est au nom du propriétaire ou de l’agence ; sinon, une procuration signée est jointe.',
    'L’assurance et la visite technique couvrent ce véhicule, et leurs dates d’expiration sont celles saisies.',
  ],
};

const REASON_OPTIONS = [
  { value: '', label: 'Choisir un motif' },
  ...(Object.keys(rejectionReasonLabels) as Reason[]).map((reason) => ({
    value: reason,
    label: rejectionReasonLabels[reason],
  })),
];

export function ReviewDetail() {
  const { id } = useParams<{ id: string }>();
  const [request, setRequest] = useState<VerificationReviewDetail | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'not-found' | 'failed'>('loading');

  useEffect(() => {
    void call(api.GET('/api/v1/admin/verifications/{id}', { params: { path: { id } } })).then(
      (result) => {
        if (result.ok) {
          setRequest(result.data);
          return setState('ready');
        }
        const status = (result.error as { statusCode?: number } | undefined)?.statusCode;
        setState(status === 404 || status === 400 ? 'not-found' : 'failed');
      },
    );
  }, [id]);

  if (state === 'loading') return <p className="text-body text-secondary">Chargement…</p>;
  if (!request) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert>
          {state === 'not-found'
            ? 'Ce dossier n’existe pas.'
            : 'Impossible de charger le dossier. Réessayez plus tard.'}
        </FormAlert>
        <BackLink />
      </div>
    );
  }

  const { applicant, agency } = request;
  return (
    <div className="flex flex-col gap-6">
      <BackLink />
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">
          {verificationKindLabels[request.kind]}
          {request.documentType && ` · ${documentTypeLabels[request.documentType]}`}
        </h1>
        <p className="text-body text-secondary">
          {verificationStatusLabels[request.status]} · Envoyé le{' '}
          {formatDateTime(request.submittedAt)}
        </p>
      </div>

      <Card title="Demandeur">
        <dl className="grid gap-x-6 gap-y-2 text-body sm:grid-cols-[auto_1fr]">
          <dt className="text-secondary">Nom</dt>
          <dd className="font-medium">
            {applicant.firstName} {applicant.lastName}
          </dd>
          <dt className="text-secondary">E-mail</dt>
          <dd>{applicant.email}</dd>
          <dt className="text-secondary">Téléphone</dt>
          <dd>{applicant.phone ?? 'Non renseigné'}</dd>
          {agency && (
            <>
              <dt className="text-secondary">Agence</dt>
              <dd className="font-medium">
                {agency.name} ({agency.city})
              </dd>
              <dt className="text-secondary">Identité du titulaire</dt>
              <dd>{personVerificationLabels[request.ownerIdentityStatus ?? 'NONE']}</dd>
            </>
          )}
          {request.vehicle && (
            <>
              <dt className="text-secondary">Véhicule</dt>
              <dd className="font-medium">
                {request.vehicle.make} {request.vehicle.model} ({request.vehicle.year})
              </dd>
              <dt className="text-secondary">Immatriculation</dt>
              <dd className="font-medium">{request.vehicle.registrationNumber}</dd>
            </>
          )}
          {request.insuranceExpiresOn && (
            <>
              <dt className="text-secondary">Assurance jusqu’au</dt>
              <dd>{formatDate(request.insuranceExpiresOn)}</dd>
            </>
          )}
          {request.inspectionExpiresOn && (
            <>
              <dt className="text-secondary">Visite technique jusqu’au</dt>
              <dd>{formatDate(request.inspectionExpiresOn)}</dd>
            </>
          )}
          {request.documentExpiresOn && (
            <>
              <dt className="text-secondary">Expiration déclarée</dt>
              <dd>{formatDate(request.documentExpiresOn)}</dd>
            </>
          )}
        </dl>
      </Card>

      <Card
        title="Pièces"
        description="Les liens sont valables 5 minutes : rechargez la page s’ils ont expiré. Chaque consultation est enregistrée."
      >
        <ul className="grid gap-4 sm:grid-cols-2">
          {request.documents.map((document) => (
            <li key={document.role} className="flex flex-col gap-2">
              <span className="text-small font-medium">{documentRoleLabels[document.role]}</span>
              {document.contentType === 'application/pdf' ? (
                <a
                  href={document.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-fit text-small font-medium text-brand underline underline-offset-4"
                >
                  Ouvrir le PDF ({documentRoleLabels[document.role]})
                </a>
              ) : (
                <a href={document.url} target="_blank" rel="noopener noreferrer">
                  {/* Lien signé et temporaire vers le stockage privé : rien à optimiser ni à mettre en cache. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={document.url}
                    alt={documentRoleLabels[document.role]}
                    referrerPolicy="no-referrer"
                    className="max-h-80 w-full rounded-md border border-default object-contain"
                  />
                </a>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="À vérifier">
        <ul className="list-disc pl-5 text-body text-secondary">
          {CHECKS[request.kind].map((check) => (
            <li key={check}>{check}</li>
          ))}
        </ul>
      </Card>

      {request.status === 'PENDING' ? (
        <Decision request={request} />
      ) : (
        <Card title="Décision">
          <p className="text-body">
            {verificationStatusLabels[request.status]} le{' '}
            {formatDateTime(request.reviewedAt ?? request.submittedAt)}
            {request.rejectionReason && ` · ${rejectionReasonLabels[request.rejectionReason]}`}
          </p>
          {request.reviewerNote && (
            <p className="text-body text-secondary">« {request.reviewerNote} »</p>
          )}
        </Card>
      )}
    </div>
  );
}

function Decision({ request }: { request: VerificationReviewDetail }) {
  const router = useRouter();
  const toast = useToast();
  const noteId = useId();
  const [reason, setReason] = useState<Reason | ''>('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [pending, setPending] = useState<'approve' | 'reject' | null>(null);
  const path = { params: { path: { id: request.id } } };
  const blockedAgency = request.kind === 'AGENCY' && request.ownerIdentityStatus !== 'VERIFIED';

  const approve = async () => {
    setPending('approve');
    const result = await call(api.POST('/api/v1/admin/verifications/{id}/approve', path));
    setPending(null);
    if (!result.ok) return setErrors(toFormErrors(result.error));
    toast('Dossier validé.');
    router.push(QUEUE);
  };

  const reject = async (event: FormEvent) => {
    event.preventDefault();
    if (!reason) return setErrors({ fields: { reason: 'Choisissez un motif de refus.' } });
    if (reason === 'OTHER' && !note.trim()) {
      return setErrors({ fields: { note: 'Précisez le motif du refus.' } });
    }
    setPending('reject');
    const result = await call(
      api.POST('/api/v1/admin/verifications/{id}/reject', {
        ...path,
        body: { reason, note: note.trim() || undefined },
      }),
    );
    setPending(null);
    if (!result.ok) return setErrors(toFormErrors(result.error, ['reason', 'note']));
    toast('Dossier refusé. La personne verra le motif.');
    router.push(QUEUE);
  };

  return (
    <Card title="Décision">
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      {blockedAgency && (
        <FormAlert tone="info">
          Validez d’abord la pièce d’identité du titulaire : le dossier de l’agence ne peut pas être
          validé avant.
        </FormAlert>
      )}
      <Button
        onClick={approve}
        loading={pending === 'approve'}
        disabled={pending !== null || blockedAgency}
        className="w-fit"
      >
        Valider le dossier
      </Button>

      <form
        onSubmit={reject}
        noValidate
        className="flex flex-col gap-4 border-t border-default pt-4"
      >
        <SelectField
          label="Motif du refus"
          options={REASON_OPTIONS}
          value={reason}
          onChange={(event) => setReason(event.target.value as Reason | '')}
          error={errors.fields.reason}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={noteId} className="text-small font-medium text-primary">
            Message à la personne{reason === 'OTHER' ? ' *' : ' (facultatif)'}
          </label>
          <textarea
            id={noteId}
            value={note}
            maxLength={500}
            rows={3}
            onChange={(event) => setNote(event.target.value)}
            aria-invalid={errors.fields.note ? true : undefined}
            aria-describedby={errors.fields.note ? `${noteId}-error` : undefined}
            className={cx(
              'rounded-md border bg-surface px-3 py-2 text-body text-primary',
              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
              errors.fields.note ? 'border-danger' : 'border-strong',
            )}
          />
          {errors.fields.note && (
            <p id={`${noteId}-error`} className="text-small text-danger">
              {errors.fields.note}
            </p>
          )}
        </div>
        <Button
          type="submit"
          variant="secondary"
          loading={pending === 'reject'}
          disabled={pending !== null}
          className="w-fit"
        >
          Refuser le dossier
        </Button>
      </form>
    </Card>
  );
}

function BackLink() {
  return (
    <Link
      href={QUEUE}
      className="w-fit text-small font-medium text-brand underline underline-offset-4"
    >
      Retour aux vérifications
    </Link>
  );
}
