import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { featured as v, vehicles } from '../../_components/data';
import { PublicFrame } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Badge, Panel } from '../../_components/ui';
import { VehicleCard } from '../../_components/vehicle-card';

export const metadata: Metadata = { title: 'Demande refusée' };

export default function RequestDeclinedMockup() {
  const similar = vehicles.filter((vehicle) => vehicle.id !== v.id).slice(0, 3);
  return (
    <PublicFrame signedIn wide>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <section className="flex flex-col items-center gap-3 pt-4 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-subtle text-secondary">
            <Icon name="calendar" className="size-7" />
          </span>
          <Badge>Demande refusée</Badge>
          <h1 className="text-h1">
            {v.owner} ne peut pas vous louer la {v.model} du 12 au 19 décembre
          </h1>
          <p className="text-body text-secondary">Motif indiqué : véhicule indisponible.</p>
        </section>
        <Panel>
          <ul className="flex flex-col gap-2 text-small">
            <li className="flex items-center gap-2">
              <Icon name="check" className="size-4 text-success" />
              Aucun montant n’a été prélevé.
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="size-4 text-success" />
              Vos dates et vos options sont gardées pour une nouvelle demande.
            </li>
          </ul>
        </Panel>
      </div>

      <section aria-labelledby="similaires" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="similaires" className="text-h2">
              Libres du 12 au 19 décembre
            </h2>
            <p className="text-small text-secondary">Véhicules proches à Cotonou</p>
          </div>
          <Link href="/recherche?ville=cotonou" className="text-small font-medium text-brand">
            Voir tous les résultats
          </Link>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {similar.map((vehicle, index) => (
            <VehicleCard key={vehicle.id} vehicle={vehicle} index={index + 1} />
          ))}
        </ul>
      </section>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 sm:flex-row">
        <Link href="/recherche?ville=cotonou" className={buttonClasses({ fullWidth: true })}>
          Chercher un autre véhicule
        </Link>
        <Link
          href="/maquettes/locations"
          className={buttonClasses({ variant: 'secondary', fullWidth: true })}
        >
          Mes réservations
        </Link>
      </div>
    </PublicFrame>
  );
}
