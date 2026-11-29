import type { Metadata } from 'next';
import Link from 'next/link';
import { vehicles } from '../_components/data';
import { AccountFrame, PageHeading } from '../_components/frames';
import { Icon } from '../_components/icons';
import { Badge, PhotoPlaceholder, type Tone } from '../_components/ui';

export const metadata: Metadata = { title: 'Mes réservations' };

const groups: {
  title: string;
  items: { vehicle: number; dates: string; status: string; tone: Tone; action?: string }[];
}[] = [
  {
    title: 'En cours et à venir',
    items: [
      {
        vehicle: 0,
        dates: '12 → 19 déc. 2026',
        status: 'Confirmée',
        tone: 'success',
        action: 'Départ dans 13 jours',
      },
      {
        vehicle: 4,
        dates: '24 → 26 déc. 2026',
        status: 'En attente de l’agence',
        tone: 'info',
        action: 'Réponse avant demain 9 h',
      },
      {
        vehicle: 1,
        dates: '2 → 4 janv. 2027',
        status: 'À payer',
        tone: 'accent',
        action: 'Payer avant ce soir 23 h 30',
      },
    ],
  },
  {
    title: 'Terminées',
    items: [
      {
        vehicle: 2,
        dates: '3 → 5 nov. 2026',
        status: 'Terminée',
        tone: 'neutral',
        action: 'Laisser un avis',
      },
      { vehicle: 5, dates: '18 → 19 oct. 2026', status: 'Annulée, remboursée', tone: 'neutral' },
    ],
  },
];

export default function MyBookingsMockup() {
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading title="Mes réservations" />
      {groups.map(({ title, items }) => (
        <section key={title} className="flex flex-col gap-3">
          <h2 className="text-h3">{title}</h2>
          <ul className="flex flex-col gap-3">
            {items.map(({ vehicle: index, dates, status, tone, action }) => {
              const vehicle = vehicles[index]!;
              return (
                <li key={vehicle.id}>
                  <Link
                    href={
                      action === 'Laisser un avis'
                        ? '/maquettes/avis'
                        : '/maquettes/locations/detail'
                    }
                    className="flex items-center gap-4 rounded-lg border border-default bg-surface p-3 hover:border-brand focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    <PhotoPlaceholder
                      label={`${vehicle.make} ${vehicle.model}`}
                      tone={index}
                      className="w-20 shrink-0"
                    />
                    <span className="flex flex-1 flex-col gap-1">
                      <span className="text-body font-semibold">
                        {vehicle.make} {vehicle.model}
                      </span>
                      <span className="text-small text-secondary">
                        {dates} · {vehicle.owner}
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge tone={tone}>{status}</Badge>
                        {action && <span className="text-caption text-secondary">{action}</span>}
                      </span>
                    </span>
                    <Icon name="chevron" className="text-secondary" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </AccountFrame>
  );
}
