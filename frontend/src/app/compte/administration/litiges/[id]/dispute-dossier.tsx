'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import {
  Decision,
  DisputeStatusBadge,
  Messages,
  Reply,
} from '@/components/disputes/dispute-thread';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import {
  ADMIN_HOME,
  adminAccountPath,
  auditPath,
  type DisputeDossier,
  inspectionStatusLabels,
  labelOf,
  paymentMethodLabels,
  paymentStatusLabels,
  percentOf,
  transferReasonLabels,
  transferStatusLabels,
  waitingForLabels,
} from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { bookingStatusLabels, formatDeadline } from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { type Dispute, disputeReasonLabels, isOpenDispute } from '@/lib/disputes';
import {
  cleanlinessLabels,
  fileKindLabels,
  fuelLevelLabels,
  retentionReasonLabels,
} from '@/lib/inspections';
import { formatDateTime } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { profileHref } from '@/lib/reviews';
import { formatFcfa } from '@/lib/vehicles';
import { DecisionForm } from './decision-form';

type Inspection = DisputeDossier['inspections'][number];
type Photo = Inspection['photos'][number];

const text = (labels: object, value: string | null) =>
  value === null ? '—' : labelOf(labels as Record<string, string>, value);

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-small text-secondary">{label}</dt>
          <dd className="text-small">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Photos({ photos }: { photos: Photo[] }) {
  if (photos.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {photos.map((photo, index) => {
        const label = text(fileKindLabels, photo.kind);
        return (
          <li key={`${photo.url}-${index}`}>
            <a
              href={photo.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col gap-1 rounded-sm focus-visible:outline-2 focus-visible:outline-focus"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- lien signé, 5 minutes */}
              <img
                src={photo.url}
                alt={`${label}, ${formatDateTime(photo.takenAt)}`}
                className="aspect-4/3 w-full rounded-sm bg-subtle object-cover"
              />
              <span className="text-caption text-secondary">
                {label} · {formatDateTime(photo.takenAt)}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function InspectionBlock({ inspection }: { inspection: Inspection }) {
  return (
    <div className="flex flex-col gap-3 border-t border-default pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-small font-semibold">
        {inspection.kind === 'DEPARTURE' ? 'Départ' : 'Retour'} ·{' '}
        {text(inspectionStatusLabels, inspection.status)}
      </h3>
      <Facts
        items={[
          [
            'Envoyé',
            inspection.submittedAt ? formatDateTime(inspection.submittedAt) : 'Pas encore',
          ],
          ...(inspection.answeredAt
            ? [['Réponse du locataire', formatDateTime(inspection.answeredAt)] as [string, string]]
            : []),
          [
            'Compteur',
            inspection.odometerKm === null
              ? '—'
              : `${inspection.odometerKm.toLocaleString('fr-FR')} km`,
          ],
          ['Carburant', text(fuelLevelLabels, inspection.fuelLevel)],
          ['Propreté', text(cleanlinessLabels, inspection.cleanliness)],
          ...(inspection.notes ? [['Notes', inspection.notes] as [string, string]] : []),
          ...(inspection.retentionAmount > 0
            ? [
                [
                  'Retenue demandée',
                  `${formatFcfa(inspection.retentionAmount)} · ${text(retentionReasonLabels, inspection.retentionReason)}${inspection.retentionComment ? ` · « ${inspection.retentionComment} »` : ''}`,
                ] as [string, string],
              ]
            : []),
          ...(inspection.renterComment
            ? [['Commentaire du locataire', inspection.renterComment] as [string, string]]
            : []),
        ]}
      />
      <Photos photos={inspection.photos} />
      {inspection.damages.length > 0 && (
        <ul className="flex flex-col gap-3" aria-label="Dégâts relevés">
          {inspection.damages.map((damage, index) => (
            <li key={`${damage.area}-${index}`} className="flex flex-col gap-2">
              <p className="text-small">
                <span className="font-medium">{damage.area}</span> · {damage.description}
              </p>
              <Photos photos={damage.photos} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Money({ dossier }: { dossier: DisputeDossier }) {
  return (
    <Card title="Paiements et virements">
      {dossier.payments.length === 0 ? (
        <p className="text-small text-secondary">Aucun paiement.</p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label="Paiements">
          {dossier.payments.map((payment) => (
            <li key={payment.id} className="flex flex-wrap justify-between gap-2 text-small">
              <span>
                {text(paymentMethodLabels, payment.method)} ·{' '}
                {text(paymentStatusLabels, payment.status)}
                {payment.completedAt && ` le ${formatDateTime(payment.completedAt)}`}
                {!payment.applied && payment.status === 'SUCCEEDED' && ' · non appliqué'}
              </span>
              <span className="font-medium">{formatFcfa(payment.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {dossier.transfers.length > 0 && (
        <ul className="flex flex-col gap-1 border-t border-default pt-3" aria-label="Virements">
          {dossier.transfers.map((transfer) => (
            <li key={transfer.id} className="flex flex-wrap justify-between gap-2 text-small">
              <span>
                {transfer.kind === 'REFUND' ? 'Remboursement' : 'Versement'} ·{' '}
                {text(transferReasonLabels, transfer.reason)} ·{' '}
                {text(transferStatusLabels, transfer.status)}
                {transfer.waitingFor && ` (${text(waitingForLabels, transfer.waitingFor)})`}
              </span>
              <span className="font-medium">
                {formatFcfa(transfer.amount)}
                {transfer.grossAmount !== transfer.amount &&
                  ` sur ${formatFcfa(transfer.grossAmount)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// Dossier d'un litige pour l'opératrice (CU-LIT-02) : faits, échanges, états des lieux, argent,
// historique, puis la décision.
export function DisputeDossierView() {
  const { id } = useParams<{ id: string }>();
  const [dossier, setDossier] = useState<DisputeDossier | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    void call(api.GET('/api/v1/admin/disputes/{id}', { params: { path: { id } } })).then(
      (result) => (result.ok ? setDossier(result.data) : setFailed(true)),
    );
  }, [id]);
  useEffect(load, [load]);

  if (failed) {
    return (
      <FormAlert>
        Litige introuvable. <Link href={`${ADMIN_HOME}/litiges`}>Retour aux litiges</Link>
      </FormAlert>
    );
  }
  if (!dossier) return <p className="text-body text-secondary">Chargement…</p>;

  const { dispute, booking, contract, limits } = dossier;
  const open = isOpenDispute(dispute.status);
  const replace = (next: Dispute) =>
    setDossier((current) => current && { ...current, dispute: next });
  const party = (side: 'RENTER' | 'OWNER') =>
    side === 'RENTER' ? `${booking.renter.name} (locataire)` : `${booking.owner.name} (loueur)`;
  const overdue = open && new Date(dispute.decideBy) < new Date();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`${ADMIN_HOME}/litiges`}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Retour aux litiges
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-h1">Litige {dispute.reference}</h1>
          <DisputeStatusBadge status={dispute.status} />
        </div>
        <p className="text-small text-secondary">
          {disputeReasonLabels[dispute.reason]}
          {dispute.automatic && ' · ouvert par la contestation de la retenue'}
        </p>
        {open && (
          <p className={overdue ? 'text-small font-medium text-danger' : 'text-small'}>
            {overdue ? 'Décision en retard : due le ' : 'Décision due le '}
            {formatDeadline(dispute.decideBy)}
            {dispute.status === 'OPEN' &&
              ` · réponse de l’autre partie attendue avant le ${formatDeadline(dispute.respondBy)}`}
          </p>
        )}
      </div>

      <Card title="Dossier">
        <Facts
          items={[
            ['Ouvert par', `${party(dispute.openedBy)}, le ${formatDateTime(dispute.createdAt)}`],
            ...(dispute.contestedAmount > 0
              ? [['Montant contesté', formatFcfa(dispute.contestedAmount)] as [string, string]]
              : []),
            [
              'Réservation',
              `${booking.reference} · ${booking.vehicle} · ${text(bookingStatusLabels, booking.status)}`,
            ],
            [
              'Période',
              `Du ${dayLabel(booking.startsOn)} au ${dayLabel(booking.endsOn)} (${booking.days} jour${booking.days > 1 ? 's' : ''}${booking.withDriver ? ', avec chauffeur' : ''})`,
            ],
            [
              'Prix et caution',
              `${formatFcfa(booking.totalAmount)} · caution ${formatFcfa(booking.depositAmount)} · commission ${percentOf(booking.commissionRateBps)}`,
            ],
            [
              'Locataire',
              <>
                <Link
                  href={adminAccountPath(booking.renter.id)}
                  className="text-brand underline underline-offset-4"
                >
                  {booking.renter.name}
                </Link>{' '}
                · {booking.renter.email}
                {booking.renter.phone && ` · ${formatPhone(booking.renter.phone)}`}
              </>,
            ],
            [
              'Loueur',
              <Link
                key="owner"
                href={profileHref({
                  kind: booking.owner.agency ? 'AGENCY' : 'OWNER',
                  profileId: booking.owner.profileId,
                })}
                className="text-brand underline underline-offset-4"
              >
                {booking.owner.name}
                {booking.owner.agency ? ' (agence)' : ''}
              </Link>,
            ],
            [
              'Contrat',
              contract
                ? `Modèle v${contract.templateVersion}, généré le ${formatDateTime(contract.createdAt)} · empreinte ${contract.sha256.slice(0, 12)}…`
                : 'Aucun contrat',
            ],
          ]}
        />
      </Card>

      {dispute.decision && <Decision decision={dispute.decision} side="OPERATOR" />}

      <Card title="Échanges">
        <Messages dispute={dispute} viewer="OPERATOR" />
        {dispute.canWrite && <Reply dispute={dispute} onChanged={replace} />}
      </Card>

      <Card title="États des lieux">
        {dossier.inspections.length === 0 ? (
          <p className="text-small text-secondary">Aucun état des lieux.</p>
        ) : (
          dossier.inspections.map((inspection) => (
            <InspectionBlock key={inspection.kind} inspection={inspection} />
          ))
        )}
      </Card>

      <Money dossier={dossier} />

      <Card title="Historique de la réservation">
        <Link
          href={auditPath({ reference: dispute.reference })}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Litige au journal d’audit
        </Link>
        <ol className="flex flex-col gap-1" aria-label="Historique">
          {dossier.history.map((event, index) => (
            <li key={`${event.createdAt}-${index}`} className="text-small">
              <span className="text-secondary">{formatDateTime(event.createdAt)}</span> ·{' '}
              {event.fromStatus ? `${text(bookingStatusLabels, event.fromStatus)} → ` : ''}
              {text(bookingStatusLabels, event.toStatus)}
            </li>
          ))}
        </ol>
      </Card>

      {open && (
        <DecisionForm
          disputeId={dispute.id}
          limits={limits}
          contestedAmount={dispute.contestedAmount}
          onDecided={setDossier}
          onClosed={load}
        />
      )}
    </div>
  );
}
