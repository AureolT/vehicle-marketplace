'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import { formatDeadline } from '@/lib/bookings';
import type { InspectionState } from '@/lib/inspections';

// Locataire, jour du départ : sans état des lieux envoyé à l'heure dite, il déclare le véhicule non
// remis ; la réservation est annulée par le loueur et il est remboursé en totalité.
export function NotProvidedPanel({
  bookingId,
  state,
}: {
  bookingId: string;
  state: InspectionState;
}) {
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notProvided = state.notProvided;
  if (!notProvided || state.bookingStatus !== 'CONFIRMED' || state.inspection?.version) return null;

  if (!notProvided.allowed) {
    if (new Date(notProvided.from) <= new Date()) return null;
    return (
      <p className="text-small text-secondary">
        Le véhicule ne vous est pas remis ? Sans état des lieux envoyé par le loueur, vous pourrez
        le déclarer à partir du {formatDeadline(notProvided.from)}.
      </p>
    );
  }

  async function declare() {
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/bookings/mine/{id}/not-provided', {
        params: { path: { id: bookingId } },
      }),
    );
    setBusy(false);
    if (!result.ok) return setError(apiMessage(result.error));
    toast('Véhicule déclaré non remis : vous êtes remboursé en totalité.', 'info');
    router.push(`/compte/reservations/${bookingId}`);
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-default p-4">
      <p className="text-small font-medium">Le véhicule ne vous a pas été remis ?</p>
      {error && <FormAlert>{error}</FormAlert>}
      {confirming ? (
        <>
          <p className="text-small text-secondary">
            La réservation sera annulée du fait du loueur et vous serez remboursé en totalité. Le
            loueur est prévenu.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button onClick={() => void declare()} loading={busy}>
              Confirmer : véhicule non remis
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
              Retour
            </Button>
          </div>
        </>
      ) : (
        <Button variant="secondary" className="w-fit" onClick={() => setConfirming(true)}>
          Déclarer le véhicule non remis
        </Button>
      )}
    </div>
  );
}
