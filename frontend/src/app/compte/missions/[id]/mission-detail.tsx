'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ContractCard } from '@/components/bookings/contract';
import { MissionCard } from '@/components/bookings/mission-card';
import { InspectionsCard } from '@/components/inspections/inspections-card';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import type { Mission } from '@/lib/bookings';

export function MissionDetail() {
  const { id } = useParams<{ id: string }>();
  const [mission, setMission] = useState<Mission | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/bookings/missions/{id}', { params: { path: { id } } })).then(
      (result) => {
        if (result.ok) setMission(result.data);
        else setFailed(true);
      },
    );
  }, [id]);

  const back = (
    <Link
      href="/compte/missions"
      className="w-fit text-small font-medium text-brand underline underline-offset-4"
    >
      Mes missions
    </Link>
  );

  if (failed) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert>
          Cette mission n’existe pas ou ne vous est plus confiée (chauffeur changé, réservation
          annulée ou expirée).
        </FormAlert>
        {back}
      </div>
    );
  }
  if (!mission) return <p className="text-body text-secondary">Chargement…</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        {back}
        <h1 className="text-h1">
          {mission.vehicle.make} {mission.vehicle.model}
        </h1>
      </div>
      <MissionCard mission={mission} />
      <InspectionsCard bookingId={id} audience="driver" bookingStatus={mission.status} />
      <ContractCard bookingId={id} audience="driver" />
    </div>
  );
}
