import type { Metadata } from 'next';
import Link from 'next/link';
import { formatFcfa } from '@/lib/vehicles';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Avatar, Badge, type Tone } from '../../_components/ui';

export const metadata: Metadata = { title: 'Demandes de réservation' };

const requests: {
  renter: string;
  vehicle: string;
  dates: string;
  amount: number;
  status: string;
  tone: Tone;
  note: string;
}[] = [
  {
    renter: 'Rodrigue Agossou',
    vehicle: 'Toyota RAV4',
    dates: '12 → 19 déc. · 7 jours',
    amount: 252_000,
    status: 'À traiter',
    tone: 'accent',
    note: 'Expire dans 3 h',
  },
  {
    renter: 'Fatou S.',
    vehicle: 'Land Cruiser Prado',
    dates: '20 → 22 déc. · avec chauffeur',
    amount: 255_000,
    status: 'À traiter',
    tone: 'accent',
    note: 'Expire dans 21 h',
  },
  {
    renter: 'Serge T.',
    vehicle: 'Land Cruiser Prado',
    dates: '3 → 6 déc. · avec chauffeur',
    amount: 340_000,
    status: 'Payée',
    tone: 'success',
    note: 'Acceptée par Brice Z.',
  },
  {
    renter: 'Aïcha B.',
    vehicle: 'Toyota RAV4',
    dates: '1 → 3 déc.',
    amount: 80_000,
    status: 'Paiement attendu',
    tone: 'info',
    note: 'Avant ce soir 20 h',
  },
];

export default function RequestsMockup() {
  return (
    <AccountFrame space="agency" active="Demandes">
      <PageHeading
        title="Demandes de réservation"
        intro="Répondez sous 24 h : au-delà, la demande expire et le locataire cherche ailleurs."
      />
      <div role="tablist" aria-label="Filtrer" className="flex gap-2">
        {['À traiter (2)', 'Acceptées', 'Refusées ou expirées'].map((label, index) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={index === 0}
            className={
              index === 0
                ? 'rounded-full bg-brand px-3 py-1.5 text-small font-medium text-on-brand'
                : 'rounded-full border border-default bg-surface px-3 py-1.5 text-small text-secondary'
            }
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="flex flex-col gap-3">
        {requests.map(({ renter, vehicle, dates, amount, status, tone, note }) => (
          <li key={renter}>
            <Link
              href="/maquettes/espace/demande"
              className="flex items-center gap-3 rounded-lg border border-default bg-surface p-4 hover:border-brand focus-visible:outline-2 focus-visible:outline-focus"
            >
              <Avatar name={renter} />
              <span className="flex flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-body font-semibold">{renter}</span>
                  <span className="text-small font-medium">{formatFcfa(amount)}</span>
                </span>
                <span className="text-small text-secondary">
                  {vehicle} · {dates}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={tone}>{status}</Badge>
                  <span className="text-caption text-secondary">{note}</span>
                </span>
              </span>
              <Icon name="chevron" className="text-secondary" />
            </Link>
          </li>
        ))}
      </ul>
    </AccountFrame>
  );
}
