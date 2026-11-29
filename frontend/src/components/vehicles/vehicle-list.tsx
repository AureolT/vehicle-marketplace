import Link from 'next/link';
import { cx } from '@/lib/cx';
import { formatFcfa, type Vehicle, vehicleStatusLabels } from '@/lib/vehicles';

const statusTones: Record<Vehicle['status'], string> = {
  DRAFT: 'bg-subtle text-secondary',
  IN_REVIEW: 'bg-info-subtle text-info',
  PUBLISHED: 'bg-success-subtle text-success',
  SUSPENDED: 'bg-danger-subtle text-danger',
  ARCHIVED: 'bg-subtle text-secondary',
};

export function VehicleStatusBadge({ status }: { status: Vehicle['status'] }) {
  return (
    <span className={cx('rounded-sm px-2 py-0.5 text-caption', statusTones[status])}>
      {vehicleStatusLabels[status]}
    </span>
  );
}

export function VehicleList({ vehicles, empty }: { vehicles: Vehicle[]; empty: string }) {
  if (vehicles.length === 0) return <p className="text-body text-secondary">{empty}</p>;
  return (
    <ul className="flex flex-col">
      {vehicles.map((vehicle) => (
        <li key={vehicle.id} className="border-t border-default first:border-t-0">
          <Link
            href={`/compte/vehicules/${vehicle.id}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-sm py-3 hover:text-brand focus-visible:outline-2 focus-visible:outline-focus"
          >
            <span className="flex flex-col">
              <span className="font-medium">
                {vehicle.make} {vehicle.model} ({vehicle.year})
              </span>
              <span className="text-small text-secondary">
                {vehicle.city.name}, {vehicle.district} · {formatFcfa(vehicle.dailyPrice)} par jour
              </span>
            </span>
            <VehicleStatusBadge status={vehicle.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
