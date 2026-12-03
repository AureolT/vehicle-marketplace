'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import { dayLabel } from '@/lib/calendar';
import {
  bookingPageOf,
  type Contract,
  type ContractAudience,
  contractOwnerName,
  contractPageOf,
  contractPdfUrl,
} from '@/lib/contracts';
import { formatDateTime } from '@/lib/labels';
import { formatFcfa } from '@/lib/vehicles';

type Loaded = { state: 'loading' } | { state: 'missing' } | { state: 'ready'; contract: Contract };

function useContract(bookingId: string): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    void call(
      api.GET('/api/v1/bookings/{id}/contract', { params: { path: { id: bookingId } } }),
    ).then((result) =>
      setLoaded(result.ok ? { state: 'ready', contract: result.data } : { state: 'missing' }),
    );
  }, [bookingId]);
  return loaded;
}

function ContractBadge({ contract }: { contract: Contract }) {
  const accepted = contract.status === 'ACCEPTED';
  return (
    <span
      className={
        accepted
          ? 'inline-flex w-fit items-center rounded-sm bg-success-subtle px-2 py-0.5 text-caption font-medium text-success'
          : 'inline-flex w-fit items-center rounded-sm bg-accent-subtle px-2 py-0.5 text-caption font-medium text-primary'
      }
    >
      {accepted ? 'Accepté par les deux parties' : 'Projet de contrat'}
    </span>
  );
}

const acceptedOn = (at: string | null, by?: string | null) =>
  at ? `Le ${formatDateTime(at)}${by ? `, par ${by}` : ''}` : 'Pas encore';

// Résumé sur la réservation : statut, acceptations, lecture et PDF. Rien tant qu'il n'y a pas de contrat.
export function ContractCard({
  bookingId,
  audience,
}: {
  bookingId: string;
  audience: ContractAudience;
}) {
  const loaded = useContract(bookingId);
  if (loaded.state !== 'ready' || loaded.contract.status !== 'ACCEPTED') return null;
  const { contract } = loaded;
  return (
    <Card
      title="Contrat de location"
      description={
        audience === 'driver'
          ? 'Le contrat entre l’agence et le locataire, figé au paiement.'
          : 'Le même pour vous deux, figé au paiement : il ne change plus.'
      }
    >
      <ContractBadge contract={contract} />
      <dl className="grid gap-3 text-small sm:grid-cols-2">
        <div>
          <dt className="text-secondary">Accepté par {contractOwnerName(contract)}</dt>
          <dd>{acceptedOn(contract.acceptances.owner.at, contract.acceptances.owner.by)}</dd>
        </div>
        <div>
          <dt className="text-secondary">
            Accepté par {contract.renter.firstName} {contract.renter.lastName}
          </dt>
          <dd>{acceptedOn(contract.acceptances.renter.at)}</dd>
        </div>
      </dl>
      {contract.cancelledAt && (
        <p className="text-small text-secondary">
          Réservation annulée le {formatDateTime(contract.cancelledAt)} : le contrat reste
          consultable.
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link
          href={contractPageOf(bookingId, audience)}
          className={buttonClasses({ variant: 'secondary' })}
        >
          Lire le contrat
        </Link>
        <a href={contractPdfUrl(bookingId)} className={buttonClasses({ variant: 'ghost' })}>
          Télécharger le PDF
        </a>
      </div>
    </Card>
  );
}

// Lien vers le projet de contrat, avec ce que l'action suivante vaut (accepter, payer).
export function ContractNotice({
  bookingId,
  audience,
  children,
}: {
  bookingId: string;
  audience: ContractAudience;
  children: React.ReactNode;
}) {
  return (
    <p className="text-small text-secondary">
      {children}{' '}
      <Link
        href={contractPageOf(bookingId, audience)}
        className="font-medium text-brand underline underline-offset-4"
      >
        Voir le projet de contrat
      </Link>
    </p>
  );
}

function Parties({ contract }: { contract: Contract }) {
  const { owner, renter } = contract;
  return (
    <dl className="grid gap-3 text-small sm:grid-cols-2">
      <div>
        <dt className="text-secondary">{owner.kind === 'AGENCY' ? 'Agence' : 'Propriétaire'}</dt>
        <dd className="flex flex-col">
          {owner.kind === 'AGENCY' ? (
            <>
              <span>
                {owner.name}, {owner.city}
                {owner.verified ? ', agence vérifiée' : ''}
              </span>
              {owner.representedBy && (
                <span className="text-secondary">Représentée par {owner.representedBy}</span>
              )}
            </>
          ) : (
            <span>
              {owner.firstName} {owner.lastName}
              {owner.identityVerified ? ', identité vérifiée' : ''}
            </span>
          )}
        </dd>
      </div>
      <div>
        <dt className="text-secondary">Locataire</dt>
        <dd>
          {renter.firstName} {renter.lastName}
          {renter.identityVerified ? ', identité vérifiée' : ''}
          {renter.driverLicenseVerified ? ', permis vérifié' : ''}
        </dd>
      </div>
    </dl>
  );
}

function Terms({ contract }: { contract: Contract }) {
  const { vehicle, period, price } = contract;
  const rows: [string, string][] = [
    [
      'Véhicule',
      `${vehicle.make} ${vehicle.model} ${vehicle.year}, ${vehicle.color.toLowerCase()}, ${vehicle.registrationNumber}`,
    ],
    ['Remise', `${vehicle.district}, ${vehicle.city}`],
    [
      'Période',
      `Du ${dayLabel(period.startsOn)} au ${dayLabel(period.endsOn)} (${period.days} jour${period.days > 1 ? 's' : ''})`,
    ],
    ['Conduite', period.withDriver ? 'Avec un chauffeur de l’agence' : 'Par le locataire'],
    [
      'Kilométrage',
      period.includedKm === null
        ? 'Illimité'
        : `${period.dailyMileageLimitKm} km par jour, ${period.includedKm} km inclus`,
    ],
    ...(price
      ? ([
          ['Prix de la location', formatFcfa(price.totalAmount)],
          ['Caution', `${formatFcfa(price.depositAmount)}, conservée par Dohoun`],
        ] as [string, string][])
      : []),
  ];
  return (
    <dl className="grid gap-3 text-small sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-secondary">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Page du contrat (projet ou figé), pour le locataire, le loueur ou le chauffeur.
export function ContractPage({ audience }: { audience: ContractAudience }) {
  const { id: bookingId } = useParams<{ id: string }>();
  const loaded = useContract(bookingId);
  const back = (
    <Link
      href={bookingPageOf(bookingId, audience)}
      className="w-fit text-small font-medium text-brand underline underline-offset-4"
    >
      {audience === 'driver' ? 'Ma mission' : 'La réservation'}
    </Link>
  );
  if (loaded.state === 'loading') return <p className="text-body text-secondary">Chargement…</p>;
  if (loaded.state === 'missing') {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <FormAlert>
          Pas de contrat pour cette réservation : elle a été refusée, a expiré ou a été annulée
          avant le paiement.
        </FormAlert>
      </div>
    );
  }
  const { contract } = loaded;
  const draft = contract.status === 'DRAFT';
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        {back}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-h1">Contrat de location</h1>
          <ContractBadge contract={contract} />
        </div>
        <p className="text-small text-secondary">
          Réservation {contract.reference} · modèle n° {contract.templateVersion}
        </p>
      </div>

      {draft ? (
        <FormAlert tone="info">
          Projet : le contrat sera figé au paiement, avec ces conditions. Le loueur l’accepte en
          acceptant la demande, le locataire en payant.
        </FormAlert>
      ) : (
        contract.cancelledAt && (
          <FormAlert tone="info">
            Réservation annulée le {formatDateTime(contract.cancelledAt)}. Le contrat n’est pas
            modifié.
          </FormAlert>
        )
      )}

      <Card title="Les parties">
        <Parties contract={contract} />
      </Card>

      <Card title="La location">
        <Terms contract={contract} />
      </Card>

      <Card title="Conditions">
        <ol className="flex flex-col gap-4">
          {contract.clauses.map((clause, index) => (
            <li key={clause.id} className="flex flex-col gap-1">
              <h3 className="text-body font-medium">
                {index + 1}. {clause.title}
              </h3>
              <p className="text-small whitespace-pre-line text-secondary">{clause.text}</p>
            </li>
          ))}
        </ol>
      </Card>

      <Card title="Acceptations">
        <dl className="grid gap-3 text-small sm:grid-cols-2">
          <div>
            <dt className="text-secondary">{contractOwnerName(contract)}</dt>
            <dd>{acceptedOn(contract.acceptances.owner.at, contract.acceptances.owner.by)}</dd>
          </div>
          <div>
            <dt className="text-secondary">
              {contract.renter.firstName} {contract.renter.lastName}
            </dt>
            <dd>{acceptedOn(contract.acceptances.renter.at)}</dd>
          </div>
        </dl>
        {contract.sha256 && (
          <p className="text-caption break-all text-secondary">
            Empreinte SHA-256 : {contract.sha256}
          </p>
        )}
      </Card>

      {!draft && (
        <a href={contractPdfUrl(bookingId)} className={buttonClasses({ fullWidth: true })}>
          Télécharger le PDF
        </a>
      )}
    </div>
  );
}
