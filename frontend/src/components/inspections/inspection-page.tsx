'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import { formatDeadline } from '@/lib/bookings';
import { bookingPageOf, type ContractAudience } from '@/lib/contracts';
import { type InspectionSlug, type InspectionState, kindTitles } from '@/lib/inspections';
import { InspectionEditor } from './inspection-editor';
import {
  OwnerSignaturePanel,
  RenterDeparturePanel,
  RenterReturnPanel,
} from './inspection-signature';
import { InspectionSummary, Remarks, signedLine } from './inspection-summary';
import { NotProvidedPanel } from './not-provided';
import { useRetentionFields } from './retention-fields';
import { ReturnReview } from './return-review';

function Badge({ tone, children }: { tone: 'success' | 'accent'; children: React.ReactNode }) {
  return (
    <span
      className={
        tone === 'success'
          ? 'inline-flex w-fit items-center rounded-sm bg-success-subtle px-2 py-0.5 text-caption font-medium text-success'
          : 'inline-flex w-fit items-center rounded-sm bg-accent-subtle px-2 py-0.5 text-caption font-medium text-primary'
      }
    >
      {children}
    </span>
  );
}

function statusLine(state: InspectionState): { text: string; tone: 'info' | 'success' } | null {
  const { inspection } = state;
  if (!inspection) return null;
  const signed = signedLine(inspection);
  if (signed) return { text: signed, tone: inspection.status === 'CONTESTED' ? 'info' : 'success' };
  return null;
}

// Pourquoi rien ne peut être saisi maintenant (période pas encore ouverte, réservation pas payée…).
function closedReason(state: InspectionState, kind: InspectionSlug): string {
  if (
    new Date(state.opensAt) > new Date() &&
    ['CONFIRMED', 'IN_PROGRESS'].includes(state.bookingStatus)
  ) {
    return `${kindTitles[kind]} s’ouvre le ${formatDeadline(state.opensAt)}.`;
  }
  if (kind === 'return' && state.bookingStatus === 'CONFIRMED') {
    return 'L’état des lieux de retour s’ouvre quand la location a commencé.';
  }
  if (state.bookingStatus === 'COMPLETED') return 'La location est terminée.';
  if (state.bookingStatus === 'CANCELLED') return 'La réservation est annulée.';
  return `${kindTitles[kind]} n’est plus modifiable.`;
}

export interface InspectionPageProps {
  audience: ContractAudience;
  kind: InspectionSlug;
}

export function InspectionPage({ audience, kind }: InspectionPageProps) {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<InspectionState | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void call(
      api.GET('/api/v1/bookings/{id}/inspections/{kind}', { params: { path: { id, kind } } }),
    ).then((result) => {
      if (result.ok) setState(result.data);
      else setFailed(true);
    });
  }, [id, kind]);

  const back = (
    <Link
      href={bookingPageOf(id, audience)}
      className="w-fit text-small font-medium text-brand underline underline-offset-4"
    >
      {audience === 'driver' ? 'Ma mission' : 'La réservation'}
    </Link>
  );

  if (failed) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <FormAlert>État des lieux introuvable.</FormAlert>
      </div>
    );
  }
  if (!state) return <p className="text-body text-secondary">Chargement…</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        {back}
        <h1 className="text-h1">{kindTitles[kind]}</h1>
      </div>
      <InspectionBody kind={kind} bookingId={id} state={state} onChange={setState} />
    </div>
  );
}

// Saisie du retour : les champs de la caution s'ajoutent à la saisie commune.
function ReturnEditor({
  bookingId,
  state,
  onChange,
}: {
  bookingId: string;
  state: InspectionState;
  onChange: (state: InspectionState) => void;
}) {
  const retention = useRetentionFields({ bookingId, state, onChange });
  return (
    <InspectionEditor
      bookingId={bookingId}
      kind="return"
      state={state}
      onChange={onChange}
      extraFields={retention.fields}
      extraBody={retention.body}
    />
  );
}

function InspectionBody({
  kind,
  bookingId,
  state,
  onChange,
}: {
  kind: InspectionSlug;
  bookingId: string;
  state: InspectionState;
  onChange: (state: InspectionState) => void;
}) {
  const { inspection, party } = state;
  const status = statusLine(state);
  const renter = party === 'RENTER';
  const isReturn = kind === 'return';
  // Ce que l'état des lieux envoyé constate : au retour, comparé au départ, avec la caution.
  const constat = (current: NonNullable<InspectionState['inspection']>) =>
    isReturn ? (
      <ReturnReview state={state} />
    ) : (
      <Card title="Constat">
        <InspectionSummary inspection={current} />
      </Card>
    );

  if (inspection && (inspection.status === 'SIGNED' || inspection.status === 'CONTESTED')) {
    return (
      <>
        {status && <FormAlert tone={status.tone}>{status.text}</FormAlert>}
        {inspection.renterComment && (
          <p className="rounded-md bg-subtle px-4 py-3 text-small">
            {inspection.status === 'CONTESTED' ? 'Contestation' : 'Remarque'} du locataire : «{' '}
            {inspection.renterComment} »
          </p>
        )}
        {constat(inspection)}
      </>
    );
  }

  if (renter) {
    if (!inspection) {
      return (
        <>
          <FormAlert tone="info">
            {isReturn
              ? 'Le loueur n’a pas encore envoyé l’état des lieux de retour. Il le remplit au retour du véhicule ; vous aurez ensuite 48 h pour l’accepter ou contester une retenue.'
              : 'Le loueur n’a pas encore envoyé l’état des lieux. Il le remplit avec vous à la remise du véhicule ; vous le recevrez ici pour le vérifier et le signer.'}
          </FormAlert>
          {kind === 'departure' && <NotProvidedPanel bookingId={bookingId} state={state} />}
        </>
      );
    }
    if (inspection.status === 'DRAFT') {
      return (
        <>
          <FormAlert tone="info">
            Le loueur corrige l’état des lieux. Vous serez prévenu quand il sera de nouveau prêt à
            signer.
          </FormAlert>
          <Remarks inspection={inspection} />
        </>
      );
    }
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="success">Signé par {inspection.submittedBy ?? 'le loueur'}</Badge>
          {state.signable && (
            <Badge tone="accent">
              {isReturn ? 'En attente de votre réponse' : 'En attente de votre signature'}
            </Badge>
          )}
        </div>
        {constat(inspection)}
        {state.signable &&
          (isReturn ? (
            <RenterReturnPanel bookingId={bookingId} state={state} onChange={onChange} />
          ) : (
            <RenterDeparturePanel bookingId={bookingId} state={state} onChange={onChange} />
          ))}
      </>
    );
  }

  if (state.editable) {
    return isReturn ? (
      <ReturnEditor bookingId={bookingId} state={state} onChange={onChange} />
    ) : (
      <InspectionEditor bookingId={bookingId} kind={kind} state={state} onChange={onChange} />
    );
  }
  if (inspection?.status === 'SUBMITTED') {
    return (
      <>
        {constat(inspection)}
        <OwnerSignaturePanel
          bookingId={bookingId}
          kind={kind}
          state={state}
          onChange={onChange}
          acceptLabel={isReturn ? 'Valider l’acceptation' : 'Valider la signature'}
        />
      </>
    );
  }
  return <FormAlert tone="info">{closedReason(state, kind)}</FormAlert>;
}
