import Link from 'next/link';
import { formatFcfa } from '@/lib/vehicles';
import type { MockVehicle } from './data';
import { Icon } from './icons';
import { Badge, PhotoPlaceholder, Rating } from './ui';

export function VehicleCard({ vehicle, index }: { vehicle: MockVehicle; index: number }) {
  return (
    <li>
      <Link
        href="/recherche?ville=cotonou"
        className="group flex h-full flex-col overflow-hidden rounded-lg border border-default bg-surface focus-visible:outline-2 focus-visible:outline-focus"
      >
        <PhotoPlaceholder
          label={`${vehicle.make} ${vehicle.model}`}
          tone={index}
          className="rounded-none"
        />
        <div className="flex flex-1 flex-col gap-2 p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-body font-semibold group-hover:text-brand">
              {vehicle.make} {vehicle.model} <span className="font-normal">({vehicle.year})</span>
            </h3>
            <Rating value={vehicle.rating} />
          </div>
          <p className="flex items-center gap-1 text-small text-secondary">
            <Icon name="pin" className="size-4" />
            {vehicle.district}, {vehicle.city}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Badge>{vehicle.category}</Badge>
            <Badge>{vehicle.transmission}</Badge>
            {vehicle.driver !== 'Sans chauffeur' && <Badge tone="accent">{vehicle.driver}</Badge>}
          </div>
          <div className="mt-auto flex flex-col gap-1 border-t border-default pt-3">
            <span className="text-small">
              <span className="text-body font-semibold">{formatFcfa(vehicle.dailyPrice)}</span>
              <span className="text-secondary"> / jour</span>
            </span>
            <span className="flex items-center gap-1 text-caption text-success">
              <Icon name="shield" className="size-4" />
              {vehicle.ownerKind === 'Agence' ? 'Agence vérifiée' : 'Propriétaire vérifié'}
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}
