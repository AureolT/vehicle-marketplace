import { type BookingStatus, bookingStatusLabels, bookingStatusTones } from '@/lib/bookings';
import { cx } from '@/lib/cx';
import { formatFcfa } from '@/lib/vehicles';

const tones = {
  neutral: 'bg-subtle text-secondary',
  accent: 'bg-accent-subtle text-primary',
  success: 'bg-success-subtle text-success',
  danger: 'bg-danger-subtle text-danger',
} as const;

export function BookingStatusBadge({
  status,
  labels = bookingStatusLabels,
}: {
  status: BookingStatus;
  labels?: Record<BookingStatus, string>;
}) {
  return (
    <span
      className={cx(
        'inline-flex w-fit items-center rounded-sm px-2 py-0.5 text-caption font-medium',
        tones[bookingStatusTones[status]],
      )}
    >
      {labels[status]}
    </span>
  );
}

export interface PriceDetail {
  dailyPrice: number;
  days: number;
  baseAmount: number;
  discountPercent: number;
  discountAmount: number;
  driverAmount: number;
  totalAmount: number;
  depositAmount: number;
}

// Même présentation partout : prix de la location, puis caution à part (jamais incluse dans le prix).
export function PriceBreakdown({ price }: { price: PriceDetail }) {
  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-col gap-2 text-small">
        <div className="flex justify-between gap-4">
          <dt className="text-secondary">
            {formatFcfa(price.dailyPrice)} × {price.days} jour{price.days > 1 ? 's' : ''}
          </dt>
          <dd className="whitespace-nowrap">{formatFcfa(price.baseAmount)}</dd>
        </div>
        {price.discountAmount > 0 && (
          <div className="flex justify-between gap-4 text-success">
            <dt>Réduction ({price.discountPercent} %)</dt>
            <dd className="whitespace-nowrap">− {formatFcfa(price.discountAmount)}</dd>
          </div>
        )}
        {price.driverAmount > 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-secondary">Chauffeur</dt>
            <dd className="whitespace-nowrap">{formatFcfa(price.driverAmount)}</dd>
          </div>
        )}
        <div className="mt-1 flex justify-between gap-4 border-t border-default pt-3 text-body font-semibold">
          <dt>Prix de la location</dt>
          <dd className="whitespace-nowrap">{formatFcfa(price.totalAmount)}</dd>
        </div>
      </dl>
      <p className="rounded-md bg-subtle px-4 py-3 text-small text-secondary">
        Caution : {formatFcfa(price.depositAmount)}, en plus du prix, conservée par Dohoun et
        restituée après l’état des lieux de retour.
      </p>
    </div>
  );
}
