import { formatDateTime } from '@/lib/labels';
import {
  answerMethodLabels,
  cleanlinessLabels,
  equipmentLabels,
  fileKindLabels,
  formatKm,
  fuelLevelLabels,
  type Inspection,
  type InspectionPhoto,
  REQUIRED_VIEWS,
} from '@/lib/inspections';

const timeFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Porto-Novo',
});

// Photo avec sa vue et l'heure de réception par le serveur.
export function PhotoTile({ photo, label }: { photo: InspectionPhoto; label?: string }) {
  const name = label ?? fileKindLabels[photo.kind];
  return (
    <figure className="flex flex-col gap-1">
      {photo.contentType === 'application/pdf' ? (
        <a
          href={photo.url}
          target="_blank"
          rel="noreferrer"
          className="flex aspect-[4/3] w-full items-center justify-center rounded-md border border-default bg-subtle text-small font-medium text-brand underline underline-offset-4"
        >
          Ouvrir le PDF
        </a>
      ) : (
        <a href={photo.url} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- lien de lecture signé, valable 5 minutes */}
          <img
            src={photo.url}
            alt={name}
            className="aspect-[4/3] w-full rounded-md border border-default object-cover"
          />
        </a>
      )}
      <figcaption className="text-caption text-secondary">
        {name} · {timeFormat.format(new Date(photo.takenAt))}
      </figcaption>
    </figure>
  );
}

export function sortedPhotos(photos: InspectionPhoto[]) {
  const order = (kind: string) => {
    const index = (REQUIRED_VIEWS as readonly string[]).indexOf(kind);
    return index === -1 ? REQUIRED_VIEWS.length : index;
  };
  return [...photos].sort((a, b) => order(a.kind) - order(b.kind));
}

export function Readings({ inspection }: { inspection: Inspection }) {
  const rows: [string, string][] = [
    ['Kilométrage', inspection.odometerKm === null ? '—' : formatKm(inspection.odometerKm)],
    ['Carburant', inspection.fuelLevel ? fuelLevelLabels[inspection.fuelLevel] : '—'],
    ['Propreté', inspection.cleanliness ? cleanlinessLabels[inspection.cleanliness] : '—'],
    [
      'Équipements présents',
      inspection.equipment.length
        ? inspection.equipment.map((item) => equipmentLabels[item]).join(', ')
        : 'Aucun',
    ],
  ];
  return (
    <dl className="grid gap-3 text-small sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-secondary">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      {inspection.notes && (
        <div className="sm:col-span-2">
          <dt className="text-secondary">Remarque</dt>
          <dd className="whitespace-pre-line">{inspection.notes}</dd>
        </div>
      )}
    </dl>
  );
}

export function Damages({ inspection }: { inspection: Inspection }) {
  if (inspection.damages.length === 0) {
    return <p className="text-small text-secondary">Aucun dégât signalé.</p>;
  }
  return (
    <ul className="flex flex-col gap-4">
      {inspection.damages.map((damage) => (
        <li key={damage.id} className="flex flex-col gap-2">
          <p className="text-small">
            <span className="font-medium">{damage.area}</span> : {damage.description}
          </p>
          {damage.photos.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {damage.photos.map((photo) => (
                <PhotoTile key={photo.id} photo={photo} label={`Dégât : ${damage.area}`} />
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Remarks({ inspection }: { inspection: Inspection }) {
  if (inspection.remarks.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 text-small">
      {inspection.remarks.map((remark) => (
        <li key={`${remark.kind}-${remark.createdAt}`} className="rounded-md bg-subtle px-4 py-3">
          {remark.kind === 'DIFFERENCE'
            ? `Différence signalée par ${remark.author ?? 'le locataire'} le ${formatDateTime(remark.createdAt)}`
            : `Rouvert pour correction par ${remark.author ?? 'le loueur'} le ${formatDateTime(remark.createdAt)}`}
          {remark.text && <span className="block">« {remark.text} »</span>}
        </li>
      ))}
    </ul>
  );
}

// Ce que l'état des lieux constate : relevés, photos, dégâts, historique.
export function InspectionSummary({ inspection }: { inspection: Inspection }) {
  const photos = sortedPhotos(
    inspection.photos.filter((photo) => photo.kind !== 'RETENTION_PROOF'),
  );
  return (
    <div className="flex flex-col gap-5">
      <Readings inspection={inspection} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {photos.map((photo) => (
          <PhotoTile key={photo.id} photo={photo} />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-body font-medium">Dégâts</h3>
        <Damages inspection={inspection} />
      </div>
      <Remarks inspection={inspection} />
    </div>
  );
}

export function signedLine(inspection: Inspection): string | null {
  if (!inspection.answeredAt || !inspection.answerMethod) return null;
  const what =
    inspection.status === 'CONTESTED'
      ? 'Retenue contestée'
      : inspection.kind === 'RETURN'
        ? 'Accepté'
        : 'Signé';
  return `${what} le ${formatDateTime(inspection.answeredAt)}, ${answerMethodLabels[inspection.answerMethod]}.`;
}
