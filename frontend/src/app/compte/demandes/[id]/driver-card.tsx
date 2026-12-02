'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import type { DriverCandidate, ReceivedBooking } from '@/lib/bookings';
import { cx } from '@/lib/cx';

const blocker = (driver: DriverCandidate) =>
  !driver.driverLicenseVerified
    ? 'permis non vérifié'
    : !driver.available && !driver.assigned
      ? 'déjà en mission sur ces dates'
      : null;

// Location avec chauffeur d'une agence : le titulaire ou un gérant choisit le chauffeur, une fois la
// demande acceptée et avant le départ. L'API refuse un chauffeur sans permis vérifié ou déjà pris.
export function DriverCard({
  booking,
  onChanged,
  onStale,
}: {
  booking: ReceivedBooking;
  onChanged: (booking: ReceivedBooking) => void;
  onStale: () => void;
}) {
  const toast = useToast();
  const [drivers, setDrivers] = useState<DriverCandidate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(booking.driver?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = { params: { path: { id: booking.id } } };

  useEffect(() => {
    void call(
      api.GET('/api/v1/bookings/received/{id}/drivers', {
        params: { path: { id: booking.id } },
      }),
    ).then((result) => {
      if (result.ok) setDrivers(result.data);
      else setFailed(true);
    });
  }, [booking.id, booking.driver?.id]);

  async function assign() {
    if (!selected) return setError('Choisissez un chauffeur.');
    setBusy(true);
    setError(null);
    const result = await call(
      api.PUT('/api/v1/bookings/received/{id}/driver', { ...path, body: { driverId: selected } }),
    );
    setBusy(false);
    if (!result.ok) {
      setError(apiMessage(result.error));
      if ((result.error as { statusCode?: number } | undefined)?.statusCode === 409) onStale();
      return;
    }
    toast('Chauffeur affecté : il est prévenu et voit la mission dans son espace.');
    onChanged(result.data);
  }

  async function unassign() {
    setBusy(true);
    setError(null);
    const result = await call(api.DELETE('/api/v1/bookings/received/{id}/driver', path));
    setBusy(false);
    if (!result.ok) return setError(apiMessage(result.error));
    setSelected('');
    toast('Chauffeur retiré de la mission.', 'info');
    onChanged(result.data);
  }

  const current = booking.driver;
  return (
    <Card
      title="Chauffeur"
      description={
        current
          ? `${current.firstName} ${current.lastName} assure cette location.`
          : 'Location avec chauffeur : choisissez qui conduira le locataire.'
      }
    >
      {failed && <FormAlert>Impossible de charger les chauffeurs de l’agence.</FormAlert>}
      {!failed && !drivers && <p className="text-small text-secondary">Chargement…</p>}
      {drivers?.length === 0 && (
        <p className="text-small">
          Votre agence n’a pas encore de chauffeur.{' '}
          {booking.agency && (
            <Link
              href={`/compte/agences/${booking.agency.id}`}
              className="font-medium text-brand underline underline-offset-4"
            >
              Inviter un chauffeur
            </Link>
          )}
        </p>
      )}
      {drivers && drivers.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Chauffeurs de l’agence</legend>
          {drivers.map((driver) => {
            const problem = blocker(driver);
            return (
              <label
                key={driver.id}
                className={cx(
                  'flex items-center gap-3 rounded-md border p-3 text-small',
                  selected === driver.id ? 'border-strong bg-brand-subtle' : 'border-default',
                  problem ? 'text-secondary' : 'cursor-pointer',
                )}
              >
                <input
                  type="radio"
                  name="driver"
                  value={driver.id}
                  checked={selected === driver.id}
                  disabled={Boolean(problem) || busy}
                  onChange={() => {
                    setSelected(driver.id);
                    setError(null);
                  }}
                  className="size-4"
                />
                <span className="flex flex-1 flex-wrap justify-between gap-2">
                  <span className="font-medium">
                    {driver.firstName} {driver.lastName}
                  </span>
                  <span className="text-caption text-secondary">
                    {driver.assigned ? 'affecté' : (problem ?? 'disponible')}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {error && <FormAlert>{error}</FormAlert>}
      {drivers && drivers.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            onClick={() => void assign()}
            loading={busy}
            disabled={busy || !selected || selected === current?.id}
          >
            {current ? 'Changer de chauffeur' : 'Affecter ce chauffeur'}
          </Button>
          {current && (
            <Button variant="secondary" onClick={() => void unassign()} disabled={busy}>
              Retirer le chauffeur
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
