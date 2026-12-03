'use client';

import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { cx } from '@/lib/cx';
import {
  cleanlinessLabels,
  fileKindLabels,
  formatKm,
  fuelChange,
  fuelLevelLabels,
  type Inspection,
  type InspectionState,
  mileageNote,
  REQUIRED_VIEWS,
  retentionReasonLabels,
} from '@/lib/inspections';
import { formatFcfa } from '@/lib/vehicles';
import { Damages, PhotoTile } from './inspection-summary';

function ReadingRow({
  label,
  before,
  after,
  note,
}: {
  label: string;
  before: string;
  after: string;
  note: { text: string; ok: boolean } | null;
}) {
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-default py-3 first:border-t-0 first:pt-0 sm:grid-cols-[8rem_1fr_auto]">
      <span className="text-small font-medium">{label}</span>
      <span className="text-small text-secondary max-sm:col-span-2 max-sm:row-start-2">
        {before} → <span className="text-primary">{after}</span>
      </span>
      {note ? (
        <span
          className={cx(
            'flex items-center gap-1 text-caption sm:justify-end',
            note.ok ? 'text-success' : 'text-danger',
          )}
        >
          {note.ok && <Icon name="check" className="size-3.5" />}
          {note.text}
        </span>
      ) : (
        <span />
      )}
    </li>
  );
}

export function ReturnReadings({
  departure,
  inspection,
  mileage,
}: {
  departure: Inspection;
  inspection: Inspection;
  mileage: InspectionState['mileage'];
}) {
  const dash = '—';
  const same = (a: string | null, b: string | null) =>
    a && b ? (a === b ? { text: 'Identique', ok: true } : { text: 'Différent', ok: false }) : null;
  return (
    <ul className="flex flex-col">
      <ReadingRow
        label="Kilométrage"
        before={departure.odometerKm === null ? dash : formatKm(departure.odometerKm)}
        after={inspection.odometerKm === null ? dash : formatKm(inspection.odometerKm)}
        note={mileageNote(mileage?.drivenKm ?? null, mileage?.includedKm ?? null)}
      />
      <ReadingRow
        label="Carburant"
        before={departure.fuelLevel ? fuelLevelLabels[departure.fuelLevel] : dash}
        after={inspection.fuelLevel ? fuelLevelLabels[inspection.fuelLevel] : dash}
        note={fuelChange(departure.fuelLevel, inspection.fuelLevel)}
      />
      <ReadingRow
        label="Propreté"
        before={departure.cleanliness ? cleanlinessLabels[departure.cleanliness] : dash}
        after={inspection.cleanliness ? cleanlinessLabels[inspection.cleanliness] : dash}
        note={same(departure.cleanliness, inspection.cleanliness)}
      />
    </ul>
  );
}

export function PhotoComparison({
  departure,
  inspection,
}: {
  departure: Inspection;
  inspection: Inspection;
}) {
  return (
    <ul className="flex flex-col gap-4">
      {REQUIRED_VIEWS.map((view) => {
        const before = departure.photos.find((photo) => photo.kind === view);
        const after = inspection.photos.find((photo) => photo.kind === view);
        if (!before && !after) return null;
        return (
          <li key={view} className="flex flex-col gap-2">
            <span className="text-small font-medium">{fileKindLabels[view]}</span>
            <div className="grid grid-cols-2 gap-2">
              {before ? (
                <PhotoTile photo={before} label={`Départ, ${fileKindLabels[view].toLowerCase()}`} />
              ) : (
                <span />
              )}
              {after ? (
                <PhotoTile photo={after} label={`Retour, ${fileKindLabels[view].toLowerCase()}`} />
              ) : (
                <span />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function DepositLines({
  inspection,
  answered,
}: {
  inspection: Inspection;
  answered: boolean;
}) {
  const retained = inspection.retention?.amount ?? 0;
  const contested = inspection.status === 'CONTESTED';
  return (
    <dl className="flex flex-col gap-2 text-small">
      <div className="flex justify-between gap-4">
        <dt className="text-secondary">Caution versée</dt>
        <dd className="whitespace-nowrap">{formatFcfa(inspection.depositAmount)}</dd>
      </div>
      {retained > 0 && (
        <div className="flex justify-between gap-4">
          <dt className="text-secondary">
            {contested ? 'Retenue contestée' : answered ? 'Retenue' : 'Retenue demandée'}
            {contested && (
              <span className="block text-caption">
                Conservée par Dohoun jusqu’à la décision de l’équipe
              </span>
            )}
          </dt>
          <dd className="whitespace-nowrap text-danger">− {formatFcfa(retained)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-4 border-t border-default pt-2 font-medium">
        <dt>{answered ? 'Restitué' : 'Restitué si vous acceptez'}</dt>
        <dd className="whitespace-nowrap">{formatFcfa(inspection.depositAmount - retained)}</dd>
      </div>
    </dl>
  );
}

// Retour envoyé : relevés avant → après, photos côte à côte, nouveaux dégâts, retenue et caution.
export function ReturnReview({ state }: { state: InspectionState }) {
  const inspection = state.inspection!;
  const departure = state.departure;
  const proof = inspection.photos.find((photo) => photo.kind === 'RETENTION_PROOF');
  const extras = inspection.photos.filter((photo) => photo.kind === 'EXTRA');
  const answered = inspection.status === 'SIGNED' || inspection.status === 'CONTESTED';
  return (
    <>
      <Card title="Relevés">
        {departure ? (
          <ReturnReadings departure={departure} inspection={inspection} mileage={state.mileage} />
        ) : (
          <p className="text-small text-secondary">État des lieux de départ indisponible.</p>
        )}
      </Card>
      <Card title="Comparer les photos" description="Départ à gauche, retour à droite.">
        {departure && <PhotoComparison departure={departure} inspection={inspection} />}
        {extras.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {extras.map((photo, index) => (
              <PhotoTile key={photo.id} photo={photo} label={`Photo en plus ${index + 1}`} />
            ))}
          </div>
        )}
      </Card>
      <Card title="Dégâts signalés au retour">
        <Damages inspection={inspection} />
      </Card>
      {inspection.retention && (
        <Card title={`Retenue demandée : ${formatFcfa(inspection.retention.amount)}`}>
          <p className="text-small">
            <span className="font-medium">
              {retentionReasonLabels[inspection.retention.reason]}
            </span>
            {inspection.retention.comment ? ` : ${inspection.retention.comment}` : ''}
          </p>
          {proof && (
            <a
              href={proof.url}
              target="_blank"
              rel="noreferrer"
              className="w-fit text-small font-medium text-brand underline underline-offset-4"
            >
              Voir le justificatif{proof.contentType === 'application/pdf' ? ' (PDF)' : ''}
            </a>
          )}
        </Card>
      )}
      <Card title="Caution">
        <DepositLines inspection={inspection} answered={answered} />
      </Card>
    </>
  );
}
