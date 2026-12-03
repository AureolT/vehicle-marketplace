'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import {
  type BookingDisputes,
  DISPUTE_TEXT_MAX,
  type Dispute,
  disputeReasonHints,
  disputeReasonLabels,
  openDispute,
  type PartyReason,
  sideOf,
} from '@/lib/disputes';
import { bookingPath, type ReviewAudience } from '@/lib/reviews';
import { AttachmentPicker } from './attachment-picker';
import { DisputeThread } from './dispute-thread';

interface Trip {
  vehicle: string;
  reference: string;
}

function useTrip(audience: ReviewAudience, id: string) {
  const [trip, setTrip] = useState<Trip | null>(null);
  useEffect(() => {
    const request =
      audience === 'renter'
        ? call(api.GET('/api/v1/bookings/mine/{id}', { params: { path: { id } } }))
        : call(api.GET('/api/v1/bookings/received/{id}', { params: { path: { id } } }));
    void request.then((result) => {
      if (result.ok) {
        const { vehicle, reference } = result.data;
        setTrip({ vehicle: `${vehicle.make} ${vehicle.model}`, reference });
      }
    });
  }, [audience, id]);
  return trip;
}

function OpenDisputeForm({
  bookingId,
  audience,
  reasons,
  onOpened,
}: {
  bookingId: string;
  audience: ReviewAudience;
  reasons: PartyReason[];
  onOpened: (dispute: Dispute) => void;
}) {
  const descriptionId = useId();
  const toast = useToast();
  const [reason, setReason] = useState<PartyReason | null>(
    reasons.length === 1 ? reasons[0]! : null,
  );
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<{ form?: string; fields: Record<string, string> }>({
    fields: {},
  });
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (!reason) fields.reason = 'Choisissez un motif.';
    if (!description.trim()) fields.description = 'Décrivez la situation.';
    if (!reason || Object.keys(fields).length > 0) {
      setErrors({ fields });
      return;
    }
    setBusy(true);
    setErrors({ fields: {} });
    const result = await openDispute(bookingId, { reason, description: description.trim() }, files);
    setBusy(false);
    if (result.ok) {
      toast(`Litige ${result.data.reference} ouvert.`);
      onOpened(result.data);
      return;
    }
    setErrors(toFormErrors(result.error, ['reason', 'description', 'files']));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      {audience === 'renter' && (
        <FormAlert>
          En cas d’accident ou de danger, appelez d’abord les secours (117 police, 118 pompiers).
        </FormAlert>
      )}
      <Card title="Que s’est-il passé ?">
        <fieldset
          className="flex flex-col gap-2"
          aria-invalid={errors.fields.reason ? true : undefined}
        >
          <legend className="mb-2 text-small font-medium">Motif</legend>
          {reasons.map((value) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-3 rounded-md border border-default px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-brand-subtle"
            >
              <input
                type="radio"
                name="reason"
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="mt-1"
              />
              <span className="flex flex-col">
                <span className="text-small font-medium">{disputeReasonLabels[value]}</span>
                <span className="text-caption text-secondary">{disputeReasonHints[value]}</span>
              </span>
            </label>
          ))}
          {errors.fields.reason && <p className="text-small text-danger">{errors.fields.reason}</p>}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={descriptionId} className="text-small font-medium">
            Décrivez la situation
          </label>
          <textarea
            id={descriptionId}
            rows={5}
            maxLength={DISPUTE_TEXT_MAX}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            aria-invalid={errors.fields.description ? true : undefined}
            aria-describedby={`${descriptionId}-help`}
            className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
          />
          {errors.fields.description && (
            <p className="text-small text-danger">{errors.fields.description}</p>
          )}
          <p id={`${descriptionId}-help`} className="text-caption text-secondary">
            Ce qui s’est passé, quand, et ce que vous demandez. Sans numéro de téléphone ni adresse
            e-mail : les échanges passent par Dohoun.
          </p>
        </div>
      </Card>
      <Card
        title="Pièces jointes"
        description="Les états des lieux, le contrat et l’historique de la réservation sont joints automatiquement."
      >
        <AttachmentPicker files={files} onChange={setFiles} error={errors.fields.files} />
      </Card>
      <p className="text-small text-secondary">
        L’autre partie a 48 h pour répondre ; Dohoun décide ensuite à partir des états des lieux, du
        contrat et des échanges, en 5 jours au plus.
        {audience === 'renter' &&
          ' Les sommes encore dues au loueur restent bloquées jusqu’à la décision.'}
      </p>
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <Button type="submit" disabled={busy} className="w-fit">
        {busy ? 'Envoi…' : 'Ouvrir le litige'}
      </Button>
    </form>
  );
}

// Litiges d'une réservation (CU-LIT-01) : en ouvrir un, le suivre, échanger et le retirer.
export function DisputeCenter({ audience }: { audience: ReviewAudience }) {
  const { id } = useParams<{ id: string }>();
  const trip = useTrip(audience, id);
  const [state, setState] = useState<BookingDisputes | null>(null);
  const [failed, setFailed] = useState(false);
  const backHref = bookingPath(audience, id);
  const side = sideOf(audience);

  const load = useCallback(() => {
    void call(api.GET('/api/v1/bookings/{id}/disputes', { params: { path: { id } } })).then(
      (result) => (result.ok ? setState(result.data) : setFailed(true)),
    );
  }, [id]);
  useEffect(load, [load]);

  if (failed) {
    return (
      <FormAlert>
        Réservation introuvable. <Link href={backHref}>Retour</Link>
      </FormAlert>
    );
  }
  if (!state) return <p className="text-body text-secondary">Chargement…</p>;

  const { canOpen, disputes } = state;
  const replace = (next: Dispute) =>
    setState(
      (current) =>
        current && {
          ...current,
          disputes: current.disputes.map((dispute) => (dispute.id === next.id ? next : dispute)),
        },
    );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={backHref}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Retour à la réservation
        </Link>
        <h1 className="text-h1">{disputes.length > 0 ? 'Litiges' : 'Signaler un problème'}</h1>
        {trip && (
          <p className="text-small text-secondary">
            {trip.vehicle} · réservation {trip.reference}
          </p>
        )}
      </div>
      {disputes.map((dispute) => (
        <DisputeThread key={dispute.id} dispute={dispute} side={side} onChanged={replace} />
      ))}
      {canOpen.reasons.length > 0 ? (
        <>
          {disputes.length > 0 && <h2 className="text-h2">Signaler un autre problème</h2>}
          <OpenDisputeForm
            bookingId={id}
            audience={audience}
            reasons={canOpen.reasons}
            onOpened={load}
          />
        </>
      ) : (
        disputes.length === 0 &&
        canOpen.refusal && <FormAlert tone="info">{canOpen.refusal}</FormAlert>
      )}
    </div>
  );
}
